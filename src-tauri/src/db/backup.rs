use super::*;

impl Database {
    pub(super) fn backup_dir_for(db_path: &Path) -> PathBuf {
        db_path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
            .unwrap_or_else(|| Path::new("."))
            .join("backups")
    }

    pub(super) fn temp_sibling_path(target: &Path, tag: &str) -> PathBuf {
        let parent = target
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
            .unwrap_or_else(|| Path::new("."));
        let pid = std::process::id();
        let epoch_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let mut seq = 0usize;
        loop {
            let candidate = parent.join(format!(".{tag}-{pid}-{epoch_ms}-{seq}.tmp"));
            if !candidate.exists() {
                return candidate;
            }
            seq += 1;
        }
    }

    pub(super) fn vacuum_into_atomic(conn: &Connection, dest_path: &Path) -> Result<(), DbError> {
        let temp_path = Self::temp_sibling_path(dest_path, "rekredb-vacuum");
        if let Err(err) = conn.execute("VACUUM INTO ?1", [temp_path.to_string_lossy().as_ref()]) {
            let _ = std::fs::remove_file(&temp_path);
            return Err(err.into());
        }
        if let Err(err) = std::fs::rename(&temp_path, dest_path) {
            let _ = std::fs::remove_file(&temp_path);
            return Err(err.into());
        }
        Ok(())
    }

    pub(super) fn paths_refer_to_same_file(a: &Path, b: &Path) -> bool {
        if a == b {
            return true;
        }
        match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
            (Ok(ca), Ok(cb)) => ca == cb,
            _ => false,
        }
    }

    pub(super) fn remove_wal_sidecars(db_path: &Path) {
        for suffix in ["-wal", "-shm"] {
            let mut sidecar = OsString::from(db_path.as_os_str());
            sidecar.push(suffix);
            let _ = std::fs::remove_file(PathBuf::from(sidecar));
        }
    }

    pub(super) fn create_timestamped_backup(
        conn: &Connection,
        db_path: &Path,
        stem_prefix: &str,
        prune_prefix: &str,
        max_keep: usize,
    ) -> Result<PathBuf, DbError> {
        let backup_dir = Self::backup_dir_for(db_path);
        std::fs::create_dir_all(&backup_dir)?;

        let epoch_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let mut backup_path = backup_dir.join(format!("{stem_prefix}-{epoch_ms}.db"));
        if backup_path.exists() {
            let pid = std::process::id();
            let mut seq = 1usize;
            loop {
                let candidate =
                    backup_dir.join(format!("{stem_prefix}-{epoch_ms}-{pid}-{seq}.db"));
                if !candidate.exists() {
                    backup_path = candidate;
                    break;
                }
                seq += 1;
            }
        }

        Self::vacuum_into_atomic(conn, &backup_path)?;
        Self::prune_old_backups(&backup_dir, prune_prefix, max_keep);

        Ok(backup_path)
    }

    pub(super) fn create_pre_migration_backup(
        conn: &Connection,
        db_path: &Path,
        from_version: i32,
        to_version: i32,
    ) -> Result<PathBuf, DbError> {
        let backup_path = Self::create_timestamped_backup(
            conn,
            db_path,
            &format!("rekredb-pre-v{to_version}-from-v{from_version}"),
            "rekredb-pre-v",
            MAX_PRE_MIGRATION_BACKUPS,
        )?;
        log::info!(
            "Created pre-migration database backup at {}",
            backup_path.display()
        );
        Ok(backup_path)
    }

    pub(crate) fn maybe_create_daily_backup(&self) -> Result<(), DbError> {
        let Some(db_path) = self.db_path.as_deref() else {
            return Ok(());
        };

        let conn = self.lock_conn()?;
        let has_data: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM Zamestnanci)
             OR EXISTS(SELECT 1 FROM Doklady)
             OR EXISTS(SELECT 1 FROM SportDoklady)",
            [],
            |row| row.get(0),
        )?;
        if !has_data {
            return Ok(());
        }

        let today: String =
            conn.query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))?;
        let backup_dir = Self::backup_dir_for(db_path);
        std::fs::create_dir_all(&backup_dir)?;

        let daily_path = backup_dir.join(format!("rekredb-auto-{today}.db"));
        if daily_path.exists() {
            return Ok(());
        }

        Self::vacuum_into_atomic(&conn, &daily_path)?;
        log::info!(
            "Created automatic daily database backup at {}",
            daily_path.display()
        );
        Self::prune_old_backups(&backup_dir, "rekredb-auto-", MAX_DAILY_BACKUPS);
        Ok(())
    }

    pub fn export_backup(&self, dest_path: &Path) -> Result<(), DbError> {
        if dest_path.as_os_str().is_empty() || dest_path.is_dir() {
            return Err(DbError::Validation(
                "Neplatná cieľová cesta pre zálohu.".to_string(),
            ));
        }

        if let Some(active_path) = self.db_path.as_deref() {
            if Self::paths_refer_to_same_file(dest_path, active_path) {
                return Err(DbError::Validation(
                    "Nie je možné exportovať zálohu priamo do aktívnej databázy.".to_string(),
                ));
            }
        }

        if let Some(parent) = dest_path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
        {
            std::fs::create_dir_all(parent)?;
        }

        let conn = self.lock_conn()?;
        Self::vacuum_into_atomic(&conn, dest_path)?;
        log::info!("Exported database backup to {}", dest_path.display());
        Ok(())
    }

    pub(super) fn validate_table_columns(
        conn: &Connection,
        table: &str,
        required_columns: &[&str],
    ) -> Result<(), DbError> {
        let pragma_sql = match table {
            "Zamestnanci" => "PRAGMA table_info(Zamestnanci)",
            "Doklady" => "PRAGMA table_info(Doklady)",
            "SportDoklady" => "PRAGMA table_info(SportDoklady)",
            _ => {
                return Err(DbError::Validation(
                    "Neznáma tabuľka pri kontrole zálohy.".to_string(),
                ));
            }
        };

        let mut stmt = conn.prepare(pragma_sql)?;
        let mut present: HashSet<String> = HashSet::new();
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let name: String = row.get(1)?;
            present.insert(name.to_ascii_lowercase());
        }

        if present.is_empty() {
            return Err(DbError::Validation(format!(
                "Vybraná záloha neobsahuje požadovanú tabuľku {table}."
            )));
        }

        for col in required_columns {
            if !present.contains(&col.to_ascii_lowercase()) {
                return Err(DbError::Validation(format!(
                    "Vybraná záloha nemá platnú štruktúru tabuľky {table} (chýba stĺpec {col})."
                )));
            }
        }

        Ok(())
    }

    pub(super) fn check_foreign_keys(conn: &Connection) -> Result<(), DbError> {
        let mut stmt = conn.prepare("PRAGMA foreign_key_check")?;
        let mut rows = stmt.query([])?;
        if rows.next()?.is_some() {
            return Err(DbError::Validation(
                "Vybraná záloha obsahuje porušené väzby medzi tabuľkami.".to_string(),
            ));
        }
        Ok(())
    }

    pub(super) fn copy_via_online_backup(src: &Connection, dst: &mut Connection) -> Result<(), DbError> {
        let backup = Backup::new(src, dst)?;
        backup.run_to_completion(100, Duration::from_millis(5), None)?;
        Ok(())
    }

    pub(super) fn validate_and_stage_backup(
        source_path: &Path,
        stage_path: &Path,
    ) -> Result<Connection, DbError> {
        let source_conn = Connection::open_with_flags(
            source_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|err| {
            log::warn!(
                "Invalid backup file {} on open: {}",
                source_path.display(),
                err
            );
            DbError::Validation("Vybraný súbor nie je platná SQLite databáza.".to_string())
        })?;

        let integrity: String = source_conn
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .map_err(|err| {
                log::warn!(
                    "Backup integrity_check error on {}: {}",
                    source_path.display(),
                    err
                );
                DbError::Validation("Vybraný súbor nie je platná SQLite databáza.".to_string())
            })?;
        if integrity != "ok" {
            log::warn!(
                "Backup integrity_check failed on {}: {}",
                source_path.display(),
                integrity
            );
            return Err(DbError::Validation(
                "Kontrola integrity zálohy zlyhala. Súbor je poškodený.".to_string(),
            ));
        }

        let source_version: i32 = source_conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(|_| {
                DbError::Validation("Vybraný súbor nie je platná SQLite databáza.".to_string())
            })?;
        if source_version > LATEST_SCHEMA_VERSION {
            return Err(DbError::Validation(
                "Vybraná záloha pochádza z novšej verzie aplikácie a nedá sa obnoviť.".to_string(),
            ));
        }

        let zam_cols: &[&str] = if source_version >= 4 {
            &["ID", "Meno", "Priezvisko", "Archivovany", "UvazokPercent"]
        } else if source_version >= 2 {
            &["ID", "Meno", "Priezvisko", "Archivovany"]
        } else {
            &["ID", "Meno", "Priezvisko"]
        };
        Self::validate_table_columns(&source_conn, "Zamestnanci", zam_cols)?;
        Self::validate_table_columns(
            &source_conn,
            "Doklady",
            &[
                "ID",
                "Suma",
                "Preplatene",
                "Datum",
                "Schvalene",
                "Poznamka",
                "Rok",
                "ZAM_ID",
            ],
        )?;
        let has_sport_table: bool = source_conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'SportDoklady')",
                [],
                |row| row.get(0),
            )
            .unwrap_or(false);
        if source_version >= 1 || has_sport_table {
            Self::validate_table_columns(
                &source_conn,
                "SportDoklady",
                &[
                    "ID",
                    "Suma",
                    "Preplatene",
                    "Datum",
                    "Schvalene",
                    "Poznamka",
                    "Rok",
                    "ZAM_ID",
                    "DietaMeno",
                    "DietaPriezvisko",
                    "DietaDatumNarodenia",
                    "OrganizaciaNazov",
                    "ObdobieOd",
                    "ObdobieDo",
                    "Clenstvo6M",
                    "TrvalyPobytSR",
                ],
            )?;
        }
        Self::check_foreign_keys(&source_conn)?;

        let mut stage_conn = Connection::open(stage_path)?;
        Self::copy_via_online_backup(&source_conn, &mut stage_conn)?;
        drop(source_conn);

        Self::configure_connection(&stage_conn)?;
        Self::run_migrations(&mut stage_conn)?;
        Self::check_foreign_keys(&stage_conn)?;

        Ok(stage_conn)
    }

    pub fn restore_backup(&self, source_path: &Path) -> Result<(), DbError> {
        let Some(db_path) = self.db_path.as_deref() else {
            return Err(DbError::Validation(
                "Obnova nie je podporovaná pre dočasnú databázu v pamäti.".to_string(),
            ));
        };

        if source_path.as_os_str().is_empty() || !source_path.is_file() {
            return Err(DbError::Validation(
                "Vybraný záložný súbor neexistuje.".to_string(),
            ));
        }

        if Self::paths_refer_to_same_file(source_path, db_path) {
            return Err(DbError::Validation(
                "Nie je možné obnoviť databázu zo seba samej.".to_string(),
            ));
        }

        let stage_path = Self::temp_sibling_path(db_path, "rekredb-restore-stage");
        let stage_result = Self::validate_and_stage_backup(source_path, &stage_path);
        let stage_conn = match stage_result {
            Ok(conn) => conn,
            Err(err) => {
                Self::remove_wal_sidecars(&stage_path);
                let _ = std::fs::remove_file(&stage_path);
                return Err(err);
            }
        };

        let mut live_conn = self.lock_conn()?;
        let pre_restore_backup = Self::create_timestamped_backup(
            &live_conn,
            db_path,
            "rekredb-pre-restore",
            "rekredb-pre-restore-",
            MAX_PRE_RESTORE_BACKUPS,
        );
        let pre_restore_backup = match pre_restore_backup {
            Ok(path) => path,
            Err(err) => {
                drop(stage_conn);
                Self::remove_wal_sidecars(&stage_path);
                let _ = std::fs::remove_file(&stage_path);
                return Err(err);
            }
        };

        let restore_result = (|| -> Result<(), DbError> {
            Self::copy_via_online_backup(&stage_conn, &mut live_conn)?;
            Self::configure_connection(&live_conn)?;
            live_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
            Ok(())
        })();

        drop(stage_conn);
        Self::remove_wal_sidecars(&stage_path);
        let _ = std::fs::remove_file(&stage_path);

        match restore_result {
            Ok(()) => {
                log::info!(
                    "Restored database from {} (safety backup at {})",
                    source_path.display(),
                    pre_restore_backup.display()
                );
                Ok(())
            }
            Err(err) => {
                log::error!(
                    "Database restore from {} failed ({}), rolling back from {}",
                    source_path.display(),
                    err.technical_detail(),
                    pre_restore_backup.display()
                );
                if let Ok(safety_conn) = Connection::open_with_flags(
                    &pre_restore_backup,
                    OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
                ) {
                    if let Err(rb_err) = Self::copy_via_online_backup(&safety_conn, &mut live_conn)
                    {
                        log::error!(
                            "Failed to roll back live DB from {}: {}",
                            pre_restore_backup.display(),
                            rb_err.technical_detail()
                        );
                    } else {
                        let _ = Self::configure_connection(&live_conn);
                        let _ = live_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                    }
                }
                Err(err)
            }
        }
    }

    pub(super) fn prune_old_backups(backup_dir: &Path, prefix: &str, max_keep: usize) {
        let Ok(entries) = std::fs::read_dir(backup_dir) else {
            return;
        };

        let mut backups: Vec<(String, PathBuf)> = entries
            .flatten()
            .filter_map(|entry| {
                let path = entry.path();
                if !path.is_file() {
                    return None;
                }
                let name = path.file_name()?.to_string_lossy().into_owned();
                if !name.starts_with(prefix) || !name.ends_with(".db") {
                    return None;
                }
                Some((name, path))
            })
            .collect();

        if backups.len() <= max_keep {
            return;
        }

        // Filenames embed ISO dates (YYYY-MM-DD) or epoch milliseconds, so sorting
        // descending by filename deterministically keeps the newest backups even if
        // files were copied and filesystem mtimes were rewritten.
        backups.sort_by(|a, b| b.0.cmp(&a.0));
        for (_, old_path) in backups.into_iter().skip(max_keep) {
            let _ = std::fs::remove_file(old_path);
        }
    }

}
