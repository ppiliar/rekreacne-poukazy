use crate::import::{
    ImportCandidateRow, ImportCommitResult, ImportPreviewRow, ImportRowStatus, ImportSummary,
};
use rusqlite::backup::Backup;
use rusqlite::{Connection, OpenFlags, Result as SqliteResult, TransactionBehavior};
use rusqlite_migration::{M, Migrations};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::fmt;
use std::fs::{File, OpenOptions, TryLockError};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const MAX_PREPLATENIE_CENTS: i64 = 27_500;
const PREPLATENIE_RATE_PERCENT: i64 = 55;
pub(crate) const LATEST_SCHEMA_VERSION: i32 = 4;
const MAX_PRE_MIGRATION_BACKUPS: usize = 3;
const MAX_DAILY_BACKUPS: usize = 5;
const MAX_PRE_RESTORE_BACKUPS: usize = 3;
const ARCHIVED_EMPLOYEE_ERROR: &str =
    "Nie je možné upravovať doklady archivovaného zamestnanca. Najprv ho obnovte.";

#[derive(Debug)]
pub enum DbError {
    AlreadyExists,
    ArchivedExists,
    NotFound,
    Validation(String),
    AlreadyRunning,
    Migration(String),
    LockPoisoned,
    Io(std::io::Error),
    Sqlite(rusqlite::Error),
}

impl DbError {
    pub fn technical_detail(&self) -> String {
        match self {
            DbError::AlreadyExists => "AlreadyExists".to_string(),
            DbError::ArchivedExists => "ArchivedExists".to_string(),
            DbError::NotFound => "NotFound".to_string(),
            DbError::Validation(msg) => format!("Validation: {msg}"),
            DbError::AlreadyRunning => "AlreadyRunning (lock file contention)".to_string(),
            DbError::Migration(msg) => format!("Migration: {msg}"),
            DbError::LockPoisoned => "Database mutex lock poisoned".to_string(),
            DbError::Io(err) => format!("I/O error: {err}"),
            DbError::Sqlite(err) => format!("SQLite error: {err}"),
        }
    }
}

impl fmt::Display for DbError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DbError::AlreadyExists => {
                write!(f, "Zamestnanec s týmto menom a priezviskom už existuje.")
            }
            DbError::ArchivedExists => write!(
                f,
                "Zamestnanec s týmto menom a priezviskom už existuje v archíve."
            ),
            DbError::NotFound => write!(f, "Záznam nebol nájdený."),
            DbError::Validation(msg) => write!(f, "{msg}"),
            DbError::AlreadyRunning => {
                write!(f, "Aplikácia je už spustená pre túto databázu.")
            }
            DbError::Migration(msg) => write!(f, "{msg}"),
            DbError::LockPoisoned => write!(
                f,
                "Interná chyba prístupu k databáze. Reštartujte prosím aplikáciu."
            ),
            DbError::Io(_) => write!(f, "Chyba pri práci so súborom databázy."),
            DbError::Sqlite(_) => write!(
                f,
                "Nastala chyba databázy. Podrobnosti nájdete v denníku podpory."
            ),
        }
    }
}

impl std::error::Error for DbError {}

impl From<std::io::Error> for DbError {
    fn from(err: std::io::Error) -> Self {
        DbError::Io(err)
    }
}

impl From<rusqlite::Error> for DbError {
    fn from(err: rusqlite::Error) -> Self {
        match err {
            rusqlite::Error::QueryReturnedNoRows => DbError::NotFound,
            other => DbError::Sqlite(other),
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Zamestnanec {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Meno")]
    pub meno: String,
    #[serde(rename = "Priezvisko")]
    pub priezvisko: String,
    #[serde(rename = "Archivovany")]
    pub archivovany: i32,
    #[serde(rename = "UvazokPercent")]
    pub uvazok_percent: f64,
    #[serde(rename = "DokladyCount")]
    pub doklady_count: i64,
    #[serde(rename = "DokladyCountRok")]
    pub doklady_count_rok: i64,
    #[serde(rename = "RekrePreplateneRok")]
    pub rekre_preplatene_rok: f64,
    #[serde(rename = "SportPreplateneRok")]
    pub sport_preplatene_rok: f64,
    #[serde(rename = "CakajuceCount")]
    pub cakajuce_count: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Doklad {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Suma")]
    pub suma: f64,
    #[serde(rename = "Preplatene")]
    pub preplatene: f64,
    #[serde(rename = "Datum")]
    pub datum: String,
    #[serde(rename = "Schvalene")]
    pub schvalene: String,
    #[serde(rename = "Poznamka")]
    pub poznamka: String,
    #[serde(rename = "Rok")]
    pub rok: i32,
    #[serde(rename = "ZAM_ID")]
    pub zam_id: i32,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SportDoklad {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Suma")]
    pub suma: f64,
    #[serde(rename = "Preplatene")]
    pub preplatene: f64,
    #[serde(rename = "Datum")]
    pub datum: String,
    #[serde(rename = "Schvalene")]
    pub schvalene: String,
    #[serde(rename = "Poznamka")]
    pub poznamka: String,
    #[serde(rename = "Rok")]
    pub rok: i32,
    #[serde(rename = "ZAM_ID")]
    pub zam_id: i32,
    #[serde(rename = "DietaMeno")]
    pub dieta_meno: String,
    #[serde(rename = "DietaPriezvisko")]
    pub dieta_priezvisko: String,
    #[serde(rename = "DietaDatumNarodenia")]
    pub dieta_datum_narodenia: String,
    #[serde(rename = "OrganizaciaNazov")]
    pub organizacia_nazov: String,
    #[serde(rename = "ObdobieOd")]
    pub obdobie_od: String,
    #[serde(rename = "ObdobieDo")]
    pub obdobie_do: String,
    #[serde(rename = "Clenstvo6M")]
    pub clenstvo_6m: i32,
    #[serde(rename = "TrvalyPobytSR")]
    pub trvaly_pobyt_sr: i32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Rok {
    #[serde(rename = "Rok")]
    pub rok: i32,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReportRow {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Meno")]
    pub meno: String,
    #[serde(rename = "Priezvisko")]
    pub priezvisko: String,
    #[serde(rename = "TotalPreplatene")]
    pub total_preplatene: f64,
    #[serde(rename = "DokladyCount")]
    pub doklady_count: i32,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecalcPreview {
    pub affected_count: i64,
    pub current_total: f64,
    pub recalculated_total: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct SportChildProfile {
    #[serde(rename = "DietaMeno")]
    pub dieta_meno: String,
    #[serde(rename = "DietaPriezvisko")]
    pub dieta_priezvisko: String,
    #[serde(rename = "DietaDatumNarodenia")]
    pub dieta_datum_narodenia: String,
    #[serde(rename = "OrganizaciaNazov")]
    pub organizacia_nazov: String,
    #[serde(rename = "Clenstvo6M")]
    pub clenstvo_6m: i32,
    #[serde(rename = "TrvalyPobytSR")]
    pub trvaly_pobyt_sr: i32,
}

pub struct Database {
    conn: Mutex<Connection>,
    db_path: Option<PathBuf>,
    _lock_file: Option<File>,
}

impl Drop for Database {
    fn drop(&mut self) {
        if let Ok(conn) = self.conn.lock() {
            let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        }
    }
}

impl Database {
    pub fn new(db_path: PathBuf) -> Result<Self, DbError> {
        let lock_file = Self::acquire_instance_lock(&db_path)?;

        let existed_with_data = db_path.exists()
            && std::fs::metadata(&db_path)
                .map(|m| m.len() > 0)
                .unwrap_or(false);

        let mut conn = Connection::open(&db_path)?;
        Self::configure_connection(&conn)?;

        let current_version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if current_version > LATEST_SCHEMA_VERSION {
            return Err(DbError::Migration(
                "Databáza bola vytvorená novšou verziou aplikácie. Aktualizujte prosím aplikáciu."
                    .to_string(),
            ));
        }

        if existed_with_data && current_version < LATEST_SCHEMA_VERSION {
            Self::create_pre_migration_backup(
                &conn,
                &db_path,
                current_version,
                LATEST_SCHEMA_VERSION,
            )?;
        }

        Self::run_migrations(&mut conn)?;
        let db = Database {
            conn: Mutex::new(conn),
            db_path: Some(db_path),
            _lock_file: Some(lock_file),
        };
        if let Err(err) = db.maybe_create_daily_backup() {
            log::warn!("Skipping automatic daily backup: {}", err.technical_detail());
        }
        Ok(db)
    }

    pub fn db_path(&self) -> Option<&Path> {
        self.db_path.as_deref()
    }

    pub fn schema_version(&self) -> Result<i32, DbError> {
        let conn = self.lock_conn()?;
        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        Ok(version)
    }

    pub fn local_today_iso(&self) -> Result<String, DbError> {
        let conn = self.lock_conn()?;
        let today: String =
            conn.query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))?;
        Ok(today)
    }

    pub fn checkpoint_wal(&self) -> Result<(), DbError> {
        let conn = self.lock_conn()?;
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        Ok(())
    }

    fn lock_file_path_for(db_path: &Path) -> PathBuf {
        let mut lock_os = OsString::from(db_path.as_os_str());
        lock_os.push(".lock");
        PathBuf::from(lock_os)
    }

    fn acquire_instance_lock(db_path: &Path) -> Result<File, DbError> {
        if let Some(parent) = db_path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
        {
            std::fs::create_dir_all(parent)?;
        }
        let lock_path = Self::lock_file_path_for(db_path);
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .truncate(false)
            .open(&lock_path)?;
        match file.try_lock() {
            Ok(()) => Ok(file),
            Err(TryLockError::WouldBlock) => Err(DbError::AlreadyRunning),
            Err(TryLockError::Error(err)) => Err(DbError::Io(err)),
        }
    }

    fn backup_dir_for(db_path: &Path) -> PathBuf {
        db_path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
            .unwrap_or_else(|| Path::new("."))
            .join("backups")
    }

    fn temp_sibling_path(target: &Path, tag: &str) -> PathBuf {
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

    fn vacuum_into_atomic(conn: &Connection, dest_path: &Path) -> Result<(), DbError> {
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

    fn paths_refer_to_same_file(a: &Path, b: &Path) -> bool {
        if a == b {
            return true;
        }
        match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
            (Ok(ca), Ok(cb)) => ca == cb,
            _ => false,
        }
    }

    fn remove_wal_sidecars(db_path: &Path) {
        for suffix in ["-wal", "-shm"] {
            let mut sidecar = OsString::from(db_path.as_os_str());
            sidecar.push(suffix);
            let _ = std::fs::remove_file(PathBuf::from(sidecar));
        }
    }

    fn create_timestamped_backup(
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

    fn create_pre_migration_backup(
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

    fn validate_table_columns(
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

    fn check_foreign_keys(conn: &Connection) -> Result<(), DbError> {
        let mut stmt = conn.prepare("PRAGMA foreign_key_check")?;
        let mut rows = stmt.query([])?;
        if rows.next()?.is_some() {
            return Err(DbError::Validation(
                "Vybraná záloha obsahuje porušené väzby medzi tabuľkami.".to_string(),
            ));
        }
        Ok(())
    }

    fn copy_via_online_backup(src: &Connection, dst: &mut Connection) -> Result<(), DbError> {
        let backup = Backup::new(src, dst)?;
        backup.run_to_completion(100, Duration::from_millis(5), None)?;
        Ok(())
    }

    fn validate_and_stage_backup(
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

    fn prune_old_backups(backup_dir: &Path, prefix: &str, max_keep: usize) {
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

    pub(crate) fn configure_connection(conn: &Connection) -> SqliteResult<()> {
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;",
        )
    }

    fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>, DbError> {
        self.conn.lock().map_err(|_| DbError::LockPoisoned)
    }

    fn run_migrations(conn: &mut Connection) -> Result<(), DbError> {
        let migrations = Self::schema_migrations();
        migrations.to_latest(conn).map_err(|e| {
            log::error!("Schema migration failed: {e}");
            DbError::Migration(
                "Nepodarilo sa aktualizovať štruktúru databázy. Skontrolujte denník podpory."
                    .to_string(),
            )
        })?;

        Ok(())
    }

    fn schema_migrations() -> Migrations<'static> {
        const MIGRATIONS: &[M<'static>] = &[
            M::up(
                "CREATE TABLE IF NOT EXISTS Zamestnanci (
                    Meno TEXT NOT NULL,
                    Priezvisko TEXT NOT NULL,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE
                );

                CREATE TABLE IF NOT EXISTS Doklady (
                    Suma NUMERIC NOT NULL,
                    Preplatene NUMERIC,
                    Datum DATE,
                    Schvalene TEXT,
                    Poznamka TEXT,
                    Rok INTEGER NOT NULL,
                    ZAM_ID INTEGER NOT NULL,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
                );

                CREATE TABLE IF NOT EXISTS SportDoklady (
                    Suma NUMERIC NOT NULL,
                    Preplatene NUMERIC NOT NULL,
                    Datum DATE,
                    Schvalene TEXT NOT NULL DEFAULT 'Čakajúce',
                    Poznamka TEXT NOT NULL DEFAULT '',
                    Rok INTEGER NOT NULL,
                    ZAM_ID INTEGER NOT NULL,
                    DietaMeno TEXT NOT NULL DEFAULT '',
                    DietaPriezvisko TEXT NOT NULL DEFAULT '',
                    DietaDatumNarodenia TEXT NOT NULL DEFAULT '',
                    OrganizaciaNazov TEXT NOT NULL DEFAULT '',
                    ObdobieOd TEXT NOT NULL DEFAULT '',
                    ObdobieDo TEXT NOT NULL DEFAULT '',
                    Clenstvo6M INTEGER NOT NULL DEFAULT 0,
                    TrvalyPobytSR INTEGER NOT NULL DEFAULT 1,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
                );",
            ),
            M::up(
                "ALTER TABLE Zamestnanci ADD COLUMN Archivovany INTEGER NOT NULL DEFAULT 0;
                 CREATE INDEX IF NOT EXISTS idx_doklady_zam_rok ON Doklady(ZAM_ID, Rok);
                 CREATE INDEX IF NOT EXISTS idx_sport_doklady_zam_rok ON SportDoklady(ZAM_ID, Rok);",
            ),
            M::up(
                "CREATE TABLE Doklady_new (
                    Suma NUMERIC NOT NULL,
                    Preplatene NUMERIC,
                    Datum DATE,
                    Schvalene TEXT,
                    Poznamka TEXT,
                    Rok INTEGER NOT NULL,
                    ZAM_ID INTEGER NOT NULL,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
                );
                INSERT INTO Doklady_new (ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID)
                SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady;
                DROP TABLE Doklady;
                ALTER TABLE Doklady_new RENAME TO Doklady;
                CREATE INDEX IF NOT EXISTS idx_doklady_zam_rok ON Doklady(ZAM_ID, Rok);
                CREATE INDEX IF NOT EXISTS idx_doklady_rok ON Doklady(Rok);

                CREATE TABLE SportDoklady_new (
                    Suma NUMERIC NOT NULL,
                    Preplatene NUMERIC NOT NULL,
                    Datum DATE,
                    Schvalene TEXT NOT NULL DEFAULT 'Čakajúce',
                    Poznamka TEXT NOT NULL DEFAULT '',
                    Rok INTEGER NOT NULL,
                    ZAM_ID INTEGER NOT NULL,
                    DietaMeno TEXT NOT NULL DEFAULT '',
                    DietaPriezvisko TEXT NOT NULL DEFAULT '',
                    DietaDatumNarodenia TEXT NOT NULL DEFAULT '',
                    OrganizaciaNazov TEXT NOT NULL DEFAULT '',
                    ObdobieOd TEXT NOT NULL DEFAULT '',
                    ObdobieDo TEXT NOT NULL DEFAULT '',
                    Clenstvo6M INTEGER NOT NULL DEFAULT 0,
                    TrvalyPobytSR INTEGER NOT NULL DEFAULT 1,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
                );
                INSERT INTO SportDoklady_new (
                    ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID,
                    DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov,
                    ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR
                )
                SELECT
                    ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID,
                    DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov,
                    ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR
                FROM SportDoklady;
                DROP TABLE SportDoklady;
                ALTER TABLE SportDoklady_new RENAME TO SportDoklady;
                CREATE INDEX IF NOT EXISTS idx_sport_doklady_zam_rok ON SportDoklady(ZAM_ID, Rok);
                CREATE INDEX IF NOT EXISTS idx_sport_doklady_rok ON SportDoklady(Rok);",
            ),
            M::up("ALTER TABLE Zamestnanci ADD COLUMN UvazokPercent REAL NOT NULL DEFAULT 100.0;"),
        ];
        Migrations::from_slice(MIGRATIONS)
    }

    fn is_leap_year(year: i32) -> bool {
        (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
    }

    fn days_in_month(year: i32, month: u32) -> u32 {
        match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => {
                if Self::is_leap_year(year) {
                    29
                } else {
                    28
                }
            }
            _ => 0,
        }
    }

    pub(crate) fn normalize_date_to_iso(datum: &str) -> Option<String> {
        let mut value = datum.trim();
        if value.is_empty() || value == "-" {
            return None;
        }

        // Strip ISO datetime suffix (e.g. "2025-02-03T10:11:12").
        if let Some((date_part, _)) = value.split_once('T') {
            value = date_part.trim();
        }
        // Strip space-separated time suffix (e.g. "2025-2-3 08:00:00" or "5. 2. 2025 08:00:00")
        // without truncating Slovak spaced dates like "15. 03. 2025".
        if let Some((date_part, time_part)) = value.rsplit_once(' ') {
            if time_part.contains(':') {
                value = date_part.trim();
            }
        }

        let has_dot = value.contains('.');
        let has_slash = value.contains('/');
        let has_dash = value.contains('-');

        let sep = match (has_dot, has_slash, has_dash) {
            (true, false, false) => '.',
            (false, true, false) => '/',
            (false, false, true) => '-',
            _ => return None,
        };

        let parts: Vec<&str> = value.split(sep).map(str::trim).collect();
        if parts.len() != 3 {
            return None;
        }
        if parts
            .iter()
            .any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit()))
        {
            return None;
        }

        let (year, month, day) = if parts[0].len() == 4 && parts[1].len() <= 2 && parts[2].len() <= 2
        {
            // YYYY-M-D
            (
                parts[0].parse::<i32>().ok()?,
                parts[1].parse::<u32>().ok()?,
                parts[2].parse::<u32>().ok()?,
            )
        } else if parts[2].len() == 4 && parts[0].len() <= 2 && parts[1].len() <= 2 {
            // D.M.YYYY or D/M/YYYY
            (
                parts[2].parse::<i32>().ok()?,
                parts[1].parse::<u32>().ok()?,
                parts[0].parse::<u32>().ok()?,
            )
        } else {
            return None;
        };

        if (1900..=2100).contains(&year)
            && (1..=12).contains(&month)
            && day >= 1
            && day <= Self::days_in_month(year, month)
        {
            Some(format!("{year:04}-{month:02}-{day:02}"))
        } else {
            None
        }
    }

    fn parse_iso_year_month(iso: &str) -> Option<(i32, i32)> {
        let mut parts = iso.split('-');
        let year = parts.next()?.parse::<i32>().ok()?;
        let month = parts.next()?.parse::<i32>().ok()?;
        Some((year, month))
    }

    fn validate_optional_date(datum: &str, field_label: &str) -> Result<Option<String>, DbError> {
        let trimmed = datum.trim();
        if trimmed.is_empty() || trimmed == "-" {
            return Ok(None);
        }

        Self::normalize_date_to_iso(trimmed)
            .map(Some)
            .ok_or_else(|| DbError::Validation(format!("Neplatný dátum pre pole {field_label}.")))
    }

    fn validate_voucher_datum(
        datum: &str,
        schvalene: &str,
        rok: i32,
    ) -> Result<Option<String>, DbError> {
        let normalized = Self::validate_optional_date(datum, "Dátum")?;
        if schvalene == "Schválené" {
            let Some(ref iso) = normalized else {
                return Err(DbError::Validation(
                    "Pri schválenom doklade je povinné vyplniť dátum.".to_string(),
                ));
            };
            if let Some((datum_year, _)) = Self::parse_iso_year_month(iso) {
                if datum_year != rok {
                    return Err(DbError::Validation(
                        "Rok dátumu sa musí zhodovať s vybraným rokom dokladu.".to_string(),
                    ));
                }
            }
        }
        Ok(normalized)
    }

    fn validate_suma_cents(suma: f64) -> Result<i64, DbError> {
        if !suma.is_finite() || suma <= 0.0 || suma > 1_000_000_000.0 {
            return Err(DbError::Validation(
                "Suma musí byť kladné číslo najviac 1 000 000 000 €.".to_string(),
            ));
        }

        let cents = (suma * 100.0).round() as i64;
        if cents <= 0 {
            return Err(DbError::Validation(
                "Suma musí byť väčšia ako 0,00 €.".to_string(),
            ));
        }

        Ok(cents)
    }

    fn cents_to_euros(cents: i64) -> f64 {
        (cents as f64) / 100.0
    }

    fn euros_to_cents(value: f64) -> i64 {
        if !value.is_finite() {
            return 0;
        }
        (value * 100.0).round() as i64
    }

    pub(crate) fn compute_55_percent_cents(suma_cents: i64) -> i64 {
        (suma_cents * PREPLATENIE_RATE_PERCENT + 50) / 100
    }

    pub(crate) fn validate_uvazok_percent(value: f64) -> Result<f64, DbError> {
        if !value.is_finite() || value <= 0.0 || value > 100.0 {
            return Err(DbError::Validation(
                "Úväzok musí byť v rozsahu 0,01 % až 100 %.".to_string(),
            ));
        }
        let bps = (value * 100.0).round() as i64;
        if !(1..=10_000).contains(&bps) {
            return Err(DbError::Validation(
                "Úväzok musí byť v rozsahu 0,01 % až 100 %.".to_string(),
            ));
        }
        Ok((bps as f64) / 100.0)
    }

    pub(crate) fn annual_limit_cents_for_uvazok(uvazok_percent: f64) -> i64 {
        let safe = if uvazok_percent.is_finite() && uvazok_percent > 0.0 {
            uvazok_percent
        } else {
            100.0
        };
        let bps = ((safe * 100.0).round() as i64).clamp(1, 10_000);
        (MAX_PREPLATENIE_CENTS * bps + 9_999) / 10_000
    }

    fn employee_annual_limit_cents(conn: &Connection, zam_id: i32) -> Result<i64, DbError> {
        let uvazok_percent: f64 = conn.query_row(
            "SELECT UvazokPercent FROM Zamestnanci WHERE ID = ?",
            [zam_id],
            |row| row.get(0),
        )?;
        Ok(Self::annual_limit_cents_for_uvazok(uvazok_percent))
    }

    fn validate_schvalene(schvalene: &str) -> Result<&str, DbError> {
        let trimmed = schvalene.trim();
        match trimmed {
            "Schválené" | "Čakajúce" | "Zamietnuté" => Ok(trimmed),
            _ => Err(DbError::Validation("Neplatný stav schválenia.".to_string())),
        }
    }

    fn validate_rok(rok: i32) -> Result<i32, DbError> {
        if (1900..=2100).contains(&rok) {
            Ok(rok)
        } else {
            Err(DbError::Validation(
                "Rok musí byť v rozsahu 1900 až 2100.".to_string(),
            ))
        }
    }

    fn validate_mesiac(mesiac: i32) -> Result<i32, DbError> {
        if (1..=12).contains(&mesiac) {
            Ok(mesiac)
        } else {
            Err(DbError::Validation(
                "Mesiac musí byť v rozsahu 1 až 12.".to_string(),
            ))
        }
    }

    fn validate_flag(value: i32, field_label: &str) -> Result<i32, DbError> {
        match value {
            0 | 1 => Ok(value),
            _ => Err(DbError::Validation(format!(
                "Neplatná hodnota poľa {field_label}."
            ))),
        }
    }

    fn table_for_kind(kind: &str) -> Result<&'static str, DbError> {
        match kind.trim() {
            "doklady" => Ok("Doklady"),
            "sport" => Ok("SportDoklady"),
            _ => Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        }
    }

    fn slovak_sort_key(input: &str) -> Vec<(u32, char)> {
        let chars: Vec<char> = input.trim().chars().flat_map(char::to_lowercase).collect();
        let mut key = Vec::with_capacity(chars.len());
        let mut i = 0;

        while i < chars.len() {
            let c = chars[i];
            let next = chars.get(i + 1).copied();

            // Slovak digraphs: ch, dz, dž
            if c == 'c' && next == Some('h') {
                key.push((116, 'c'));
                i += 2;
                continue;
            }
            if c == 'd' && next == Some('z') {
                key.push((109, 'd'));
                i += 2;
                continue;
            }
            if c == 'd' && next == Some('ž') {
                key.push((110, 'd'));
                i += 2;
                continue;
            }

            let weight = match c {
                'a' => 101,
                'á' => 102,
                'ä' => 103,
                'b' => 104,
                'c' => 105,
                'č' => 106,
                'd' => 107,
                'ď' => 108,
                'e' => 111,
                'é' => 112,
                'f' => 113,
                'g' => 114,
                'h' => 115,
                'i' => 117,
                'í' => 118,
                'j' => 119,
                'k' => 120,
                'l' => 121,
                'ĺ' => 122,
                'ľ' => 123,
                'm' => 124,
                'n' => 125,
                'ň' => 126,
                'o' => 127,
                'ó' => 128,
                'ô' => 129,
                'p' => 130,
                'q' => 131,
                'r' => 132,
                'ŕ' => 133,
                's' => 134,
                'š' => 135,
                't' => 136,
                'ť' => 137,
                'u' => 138,
                'ú' => 139,
                'v' => 140,
                'w' => 141,
                'x' => 142,
                'y' => 143,
                'ý' => 144,
                'z' => 145,
                'ž' => 146,
                ch if ch.is_ascii_digit() || ch.is_ascii_punctuation() || ch.is_whitespace() => {
                    ch as u32
                }
                other => 1000 + (other as u32),
            };
            key.push((weight, c));
            i += 1;
        }

        key
    }

    pub(crate) fn slovak_cmp(a: &str, b: &str) -> std::cmp::Ordering {
        Self::slovak_sort_key(a)
            .cmp(&Self::slovak_sort_key(b))
            .then_with(|| a.cmp(b))
    }

    fn compute_reimbursement_cents(
        conn: &Connection,
        table: &str,
        zam_id: i32,
        rok: i32,
        suma_cents: i64,
        schvalene: &str,
        exclude_id: Option<i32>,
    ) -> Result<i64, DbError> {
        if schvalene == "Zamietnuté" {
            return Ok(0);
        }

        let requested_cents = Self::compute_55_percent_cents(suma_cents);
        if requested_cents <= 0 {
            return Ok(0);
        }

        let used_cents: i64 = match (table, exclude_id) {
            ("Doklady", Some(id)) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM Doklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené' AND ID<>?",
                rusqlite::params![zam_id, rok, id],
                |row| row.get(0),
            )?,
            ("Doklady", None) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM Doklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené'",
                rusqlite::params![zam_id, rok],
                |row| row.get(0),
            )?,
            ("SportDoklady", Some(id)) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené' AND ID<>?",
                rusqlite::params![zam_id, rok, id],
                |row| row.get(0),
            )?,
            ("SportDoklady", None) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené'",
                rusqlite::params![zam_id, rok],
                |row| row.get(0),
            )?,
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let annual_limit_cents = Self::employee_annual_limit_cents(conn, zam_id)?;
        let remaining_cents = (annual_limit_cents - used_cents).max(0);
        Ok(requested_cents.min(remaining_cents))
    }

    fn employee_exists(
        conn: &Connection,
        meno: &str,
        priezvisko: &str,
        exclude_id: Option<i32>,
    ) -> SqliteResult<Option<bool>> {
        let target_meno = meno.to_lowercase();
        let target_priezvisko = priezvisko.to_lowercase();
        let mut stmt = conn.prepare("SELECT ID, Meno, Priezvisko, Archivovany FROM Zamestnanci")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            if exclude_id == Some(id) {
                continue;
            }
            let existing_meno: String = row.get(1)?;
            let existing_priezvisko: String = row.get(2)?;
            if existing_meno.trim().to_lowercase() == target_meno
                && existing_priezvisko.trim().to_lowercase() == target_priezvisko
            {
                let archivovany: i32 = row.get(3)?;
                return Ok(Some(archivovany != 0));
            }
        }
        Ok(None)
    }

    fn ensure_employee_active(conn: &Connection, zam_id: i32) -> Result<(), DbError> {
        let archivovany: i32 = conn.query_row(
            "SELECT Archivovany FROM Zamestnanci WHERE ID = ?",
            [zam_id],
            |row| row.get(0),
        )?;
        if archivovany != 0 {
            return Err(DbError::Validation(ARCHIVED_EMPLOYEE_ERROR.to_string()));
        }
        Ok(())
    }

    pub fn add_zamestnanec(
        &self,
        meno: &str,
        priezvisko: &str,
        uvazok_percent: Option<f64>,
    ) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation(
                "Meno a priezvisko sú povinné.".to_string(),
            ));
        }
        let uvazok = match uvazok_percent {
            Some(v) => Self::validate_uvazok_percent(v)?,
            None => 100.0,
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match Self::employee_exists(&tx, meno, priezvisko, None)? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        tx.execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko, UvazokPercent) VALUES (?, ?, ?)",
            rusqlite::params![meno, priezvisko, uvazok],
        )?;
        tx.commit()?;
        Ok(())
    }

    fn classify_rows_on_conn(
        conn: &Connection,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<(Vec<ImportPreviewRow>, ImportSummary), DbError> {
        let mut existing: HashMap<(String, String), bool> = HashMap::new();
        {
            let mut stmt =
                conn.prepare("SELECT Meno, Priezvisko, Archivovany FROM Zamestnanci")?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                let meno: String = row.get(0)?;
                let priezvisko: String = row.get(1)?;
                let archivovany: i32 = row.get(2)?;
                let key = (
                    meno.trim().to_lowercase(),
                    priezvisko.trim().to_lowercase(),
                );
                let is_archived = archivovany != 0;
                existing
                    .entry(key)
                    .and_modify(|prev_archived| {
                        // Prefer active status if both active and archived ever exist.
                        if !is_archived {
                            *prev_archived = false;
                        }
                    })
                    .or_insert(is_archived);
            }
        }

        let mut seen_in_file: HashSet<(String, String)> = HashSet::new();
        let mut preview_rows = Vec::with_capacity(raw_rows.len());
        let mut summary = ImportSummary::default();

        for candidate in raw_rows {
            let row_number = candidate.row_number;
            let meno = candidate.meno.trim().to_string();
            let priezvisko = candidate.priezvisko.trim().to_string();
            let (uvazok_percent, uvazok_valid) = match candidate.uvazok_percent {
                Ok(v) => (v, true),
                Err(()) => (0.0, false),
            };

            let (status, reason) = if meno.is_empty() && priezvisko.is_empty() {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Chýba meno a priezvisko".to_string()),
                )
            } else if meno.is_empty() {
                summary.invalid_count += 1;
                (ImportRowStatus::Invalid, Some("Chýba meno".to_string()))
            } else if priezvisko.is_empty() {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Chýba priezvisko".to_string()),
                )
            } else if !uvazok_valid {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Neplatný úväzok (povolené 0,01 – 100 %)".to_string()),
                )
            } else {
                let key = (meno.to_lowercase(), priezvisko.to_lowercase());
                match existing.get(&key) {
                    Some(false) => {
                        summary.duplicate_active_count += 1;
                        (
                            ImportRowStatus::DuplicateActive,
                            Some("Už existuje medzi aktívnymi".to_string()),
                        )
                    }
                    Some(true) => {
                        summary.duplicate_archived_count += 1;
                        (
                            ImportRowStatus::DuplicateArchived,
                            Some("Existuje v archíve".to_string()),
                        )
                    }
                    None => {
                        if !seen_in_file.insert(key) {
                            summary.duplicate_in_file_count += 1;
                            (
                                ImportRowStatus::DuplicateInFile,
                                Some("Duplicitný riadok v súbore".to_string()),
                            )
                        } else {
                            summary.valid_count += 1;
                            (ImportRowStatus::Valid, None)
                        }
                    }
                }
            };

            preview_rows.push(ImportPreviewRow {
                row_number,
                meno,
                priezvisko,
                uvazok_percent,
                status,
                reason,
            });
        }

        Ok((preview_rows, summary))
    }

    pub fn classify_employee_import(
        &self,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<(Vec<ImportPreviewRow>, ImportSummary), DbError> {
        let conn = self.lock_conn()?;
        Self::classify_rows_on_conn(&conn, raw_rows)
    }

    pub fn import_zamestnanci(
        &self,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<ImportCommitResult, DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (rows, summary) = Self::classify_rows_on_conn(&tx, raw_rows)?;

        let mut imported_count = 0usize;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO Zamestnanci (Meno, Priezvisko, UvazokPercent) VALUES (?, ?, ?)",
            )?;
            for row in rows {
                if row.status == ImportRowStatus::Valid {
                    stmt.execute(rusqlite::params![row.meno, row.priezvisko, row.uvazok_percent])?;
                    imported_count += 1;
                }
            }
        }

        tx.commit()?;
        Ok(ImportCommitResult {
            imported_count,
            skipped_duplicate_active: summary.duplicate_active_count,
            skipped_duplicate_archived: summary.duplicate_archived_count,
            skipped_duplicate_in_file: summary.duplicate_in_file_count,
            skipped_invalid: summary.invalid_count,
        })
    }

    pub fn edit_zamestnanec(
        &self,
        id: i32,
        meno: &str,
        priezvisko: &str,
        uvazok_percent: Option<f64>,
    ) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation(
                "Meno a priezvisko sú povinné.".to_string(),
            ));
        }
        let validated_uvazok = match uvazok_percent {
            Some(v) => Some(Self::validate_uvazok_percent(v)?),
            None => None,
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match Self::employee_exists(&tx, meno, priezvisko, Some(id))? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        let affected = match validated_uvazok {
            Some(uvazok) => tx.execute(
                "UPDATE Zamestnanci SET Meno=?, Priezvisko=?, UvazokPercent=? WHERE ID=?",
                rusqlite::params![meno, priezvisko, uvazok, id],
            )?,
            None => tx.execute(
                "UPDATE Zamestnanci SET Meno=?, Priezvisko=? WHERE ID=?",
                rusqlite::params![meno, priezvisko, id],
            )?,
        };
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn archive_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let conn = self.lock_conn()?;
        let affected = conn.execute(
            "UPDATE Zamestnanci SET Archivovany = 1 WHERE ID = ?",
            rusqlite::params![id],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    pub fn restore_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let conn = self.lock_conn()?;
        let affected = conn.execute(
            "UPDATE Zamestnanci SET Archivovany = 0 WHERE ID = ?",
            rusqlite::params![id],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    pub fn remove_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let exists: bool = tx
            .query_row("SELECT 1 FROM Zamestnanci WHERE ID=?", [id], |_| Ok(true))
            .map_err(DbError::from)
            .or_else(|err| match err {
                DbError::NotFound => Ok(false),
                other => Err(other),
            })?;
        if !exists {
            return Err(DbError::NotFound);
        }

        let voucher_count: i64 = tx.query_row(
            "SELECT (SELECT COUNT(*) FROM Doklady WHERE ZAM_ID = ?) + (SELECT COUNT(*) FROM SportDoklady WHERE ZAM_ID = ?)",
            rusqlite::params![id, id],
            |row| row.get(0),
        )?;
        if voucher_count > 0 {
            return Err(DbError::Validation(
                "Zamestnanec má priradené doklady a nedá sa odstrániť. Namiesto toho ho archivujte."
                    .to_string(),
            ));
        }

        let affected = tx.execute("DELETE FROM Zamestnanci WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    fn current_local_year(conn: &Connection) -> SqliteResult<i32> {
        conn.query_row(
            "SELECT CAST(strftime('%Y', 'now', 'localtime') AS INTEGER)",
            [],
            |row| row.get(0),
        )
    }

    fn map_zamestnanec_row(row: &rusqlite::Row<'_>) -> SqliteResult<Zamestnanec> {
        let rekre_cents: i64 = row.get(7)?;
        let sport_cents: i64 = row.get(8)?;
        Ok(Zamestnanec {
            id: row.get(0)?,
            meno: row.get(1)?,
            priezvisko: row.get(2)?,
            archivovany: row.get(3)?,
            uvazok_percent: row.get(4)?,
            doklady_count: row.get(5)?,
            doklady_count_rok: row.get(6)?,
            rekre_preplatene_rok: Self::cents_to_euros(rekre_cents),
            sport_preplatene_rok: Self::cents_to_euros(sport_cents),
            cakajuce_count: row.get(9)?,
        })
    }

    pub fn get_zamestnanec(&self, id: i32) -> Result<Zamestnanec, DbError> {
        let conn = self.lock_conn()?;
        let target_rok = Self::current_local_year(&conn)?;
        let row = conn.query_row(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany, z.UvazokPercent,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1) AS DokladyCountRok,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(d.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Schválené') AS RekreCents,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(s.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Schválené') AS SportCents,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Čakajúce') +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Čakajúce') AS CakajuceCount
             FROM Zamestnanci z WHERE z.ID=?2",
            rusqlite::params![target_rok, id],
            Self::map_zamestnanec_row,
        )?;
        Ok(row)
    }

    pub fn get_zamestnanci(&self, rok: Option<i32>) -> Result<Vec<Zamestnanec>, DbError> {
        let conn = self.lock_conn()?;
        let target_rok = match rok {
            Some(y) => Self::validate_rok(y)?,
            None => Self::current_local_year(&conn)?,
        };
        let mut stmt = conn.prepare(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany, z.UvazokPercent,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1) AS DokladyCountRok,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(d.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Schválené') AS RekreCents,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(s.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Schválené') AS SportCents,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Čakajúce') +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Čakajúce') AS CakajuceCount
             FROM Zamestnanci z",
        )?;

        let zamestnanci = stmt.query_map([target_rok], Self::map_zamestnanec_row)?;
        let result = zamestnanci.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn add_doklad(
        &self,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        zam_id: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let poznamka = poznamka.trim();

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "Doklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            None,
        )?;

        tx.execute(
            "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                zam_id
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn update_doklad(
        &self,
        id: i32,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let poznamka = poznamka.trim();

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let zam_id: i32 =
            tx.query_row("SELECT ZAM_ID FROM Doklady WHERE ID=?", [id], |row| row.get(0))?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "Doklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            Some(id),
        )?;

        let affected = tx.execute(
            "UPDATE Doklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=? WHERE ID=?",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                id
            ],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_doklad(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 =
            tx.query_row("SELECT ZAM_ID FROM Doklady WHERE ID=?", [id], |row| row.get(0))?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let affected = tx.execute("DELETE FROM Doklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    fn map_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<Doklad> {
        Ok(Doklad {
            id: row.get(0)?,
            suma: row.get(1)?,
            preplatene: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            datum: row
                .get::<_, Option<String>>(3)?
                .unwrap_or_else(|| "-".to_string()),
            schvalene: row
                .get::<_, Option<String>>(4)?
                .unwrap_or_else(|| "Čakajúce".to_string()),
            poznamka: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
            rok: row.get(6)?,
            zam_id: row.get(7)?,
        })
    }

    pub fn get_doklad(&self, id: i32) -> Result<Doklad, DbError> {
        let conn = self.lock_conn()?;
        let row = conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ID=?",
            [id],
            Self::map_doklad_row,
        )?;
        Ok(row)
    }

    pub fn get_doklady(&self, zam_id: i32, rok: i32) -> Result<Vec<Doklad>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], Self::map_doklad_row)?;
        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_roky(&self) -> Result<Vec<Rok>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM Doklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| Ok(Rok { rok: row.get(0)? }))?;
        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn add_sport_doklad(
        &self,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        zam_id: i32,
        dieta_meno: &str,
        dieta_priezvisko: &str,
        dieta_datum_narodenia: &str,
        organizacia_nazov: &str,
        obdobie_od: &str,
        obdobie_do: &str,
        clenstvo_6m: i32,
        trvaly_pobyt_sr: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Členstvo 6 mesiacov")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "Trvalý pobyt v SR")?;

        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "Dátum narodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "Obdobie od")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "Obdobie do")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation(
                    "Obdobie od nesmie byť neskôr ako obdobie do.".to_string(),
                ));
            }
        }

        let poznamka = poznamka.trim();
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;
        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "SportDoklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            None,
        )?;

        tx.execute(
            "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                zam_id,
                dieta_meno.trim(),
                dieta_priezvisko.trim(),
                normalized_dob.unwrap_or_default(),
                organizacia_nazov.trim(),
                normalized_od.unwrap_or_default(),
                normalized_do.unwrap_or_default(),
                clenstvo_6m,
                trvaly_pobyt_sr
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_sport_doklad(
        &self,
        id: i32,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        dieta_meno: &str,
        dieta_priezvisko: &str,
        dieta_datum_narodenia: &str,
        organizacia_nazov: &str,
        obdobie_od: &str,
        obdobie_do: &str,
        clenstvo_6m: i32,
        trvaly_pobyt_sr: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Členstvo 6 mesiacov")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "Trvalý pobyt v SR")?;

        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "Dátum narodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "Obdobie od")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "Obdobie do")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation(
                    "Obdobie od nesmie byť neskôr ako obdobie do.".to_string(),
                ));
            }
        }

        let poznamka = poznamka.trim();
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 = tx.query_row(
            "SELECT ZAM_ID FROM SportDoklady WHERE ID=?",
            [id],
            |row| row.get(0),
        )?;
        Self::ensure_employee_active(&tx, zam_id)?;
        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "SportDoklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            Some(id),
        )?;

        let affected = tx.execute(
            "UPDATE SportDoklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=?, DietaMeno=?, DietaPriezvisko=?, DietaDatumNarodenia=?, OrganizaciaNazov=?, ObdobieOd=?, ObdobieDo=?, Clenstvo6M=?, TrvalyPobytSR=? WHERE ID=?",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                dieta_meno.trim(),
                dieta_priezvisko.trim(),
                normalized_dob.unwrap_or_default(),
                organizacia_nazov.trim(),
                normalized_od.unwrap_or_default(),
                normalized_do.unwrap_or_default(),
                clenstvo_6m,
                trvaly_pobyt_sr,
                id
            ],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_sport_doklad(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 = tx.query_row(
            "SELECT ZAM_ID FROM SportDoklady WHERE ID=?",
            [id],
            |row| row.get(0),
        )?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let affected = tx.execute("DELETE FROM SportDoklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    fn map_sport_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<SportDoklad> {
        Ok(SportDoklad {
            id: row.get(0)?,
            suma: row.get(1)?,
            preplatene: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            datum: row
                .get::<_, Option<String>>(3)?
                .unwrap_or_else(|| "-".to_string()),
            schvalene: row
                .get::<_, Option<String>>(4)?
                .unwrap_or_else(|| "Čakajúce".to_string()),
            poznamka: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
            rok: row.get(6)?,
            zam_id: row.get(7)?,
            dieta_meno: row.get::<_, Option<String>>(8)?.unwrap_or_default(),
            dieta_priezvisko: row.get::<_, Option<String>>(9)?.unwrap_or_default(),
            dieta_datum_narodenia: row.get::<_, Option<String>>(10)?.unwrap_or_default(),
            organizacia_nazov: row.get::<_, Option<String>>(11)?.unwrap_or_default(),
            obdobie_od: row.get::<_, Option<String>>(12)?.unwrap_or_default(),
            obdobie_do: row.get::<_, Option<String>>(13)?.unwrap_or_default(),
            clenstvo_6m: row.get(14)?,
            trvaly_pobyt_sr: row.get(15)?,
        })
    }

    pub fn get_sport_doklad(&self, id: i32) -> Result<SportDoklad, DbError> {
        let conn = self.lock_conn()?;
        let row = conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ID=?",
            [id],
            Self::map_sport_doklad_row,
        )?;
        Ok(row)
    }

    pub fn get_sport_doklady(&self, zam_id: i32, rok: i32) -> Result<Vec<SportDoklad>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], Self::map_sport_doklad_row)?;
        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_sport_roky(&self) -> Result<Vec<Rok>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM SportDoklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| Ok(Rok { rok: row.get(0)? }))?;
        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_sport_child_profiles(&self, zam_id: i32) -> Result<Vec<SportChildProfile>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, Clenstvo6M, TrvalyPobytSR
             FROM SportDoklady
             WHERE ZAM_ID = ?
             ORDER BY ID DESC",
        )?;

        let mut seen: HashSet<(String, String, String, String)> = HashSet::new();
        let mut profiles = Vec::new();
        let mut rows = stmt.query([zam_id])?;
        while let Some(row) = rows.next()? {
            let dieta_meno = row
                .get::<_, Option<String>>(0)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let dieta_priezvisko = row
                .get::<_, Option<String>>(1)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let dieta_datum_narodenia = row
                .get::<_, Option<String>>(2)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let organizacia_nazov = row
                .get::<_, Option<String>>(3)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let clenstvo_6m: i32 = row.get(4)?;
            let trvaly_pobyt_sr: i32 = row.get(5)?;

            if dieta_meno.is_empty() && dieta_priezvisko.is_empty() && organizacia_nazov.is_empty()
            {
                continue;
            }

            let dedup_key = (
                dieta_meno.to_lowercase(),
                dieta_priezvisko.to_lowercase(),
                dieta_datum_narodenia.clone(),
                organizacia_nazov.to_lowercase(),
            );
            if seen.insert(dedup_key) {
                profiles.push(SportChildProfile {
                    dieta_meno,
                    dieta_priezvisko,
                    dieta_datum_narodenia,
                    organizacia_nazov,
                    clenstvo_6m,
                    trvaly_pobyt_sr,
                });
            }
        }

        Ok(profiles)
    }

    fn compute_year_recalculation(
        conn: &Connection,
        table: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<(RecalcPreview, Vec<(i32, i64)>), DbError> {
        let select_sql = match table {
            "Doklady" => {
                "SELECT ID, Suma, Preplatene, Datum, Schvalene FROM Doklady WHERE ZAM_ID = ? AND Rok = ?"
            }
            "SportDoklady" => {
                "SELECT ID, Suma, Preplatene, Datum, Schvalene FROM SportDoklady WHERE ZAM_ID = ? AND Rok = ?"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        struct RowData {
            id: i32,
            suma_cents: i64,
            current_cents: i64,
            sort_datum: String,
            schvalene: String,
        }

        let mut stmt = conn.prepare(select_sql)?;
        let mut rows_vec = Vec::new();
        let mut rows = stmt.query(rusqlite::params![zam_id, rok])?;
        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            let suma: f64 = row.get(1)?;
            let preplatene: f64 = row.get::<_, Option<f64>>(2)?.unwrap_or(0.0);
            let datum: Option<String> = row.get(3)?;
            let schvalene: String = row
                .get::<_, Option<String>>(4)?
                .unwrap_or_else(|| "Čakajúce".to_string());

            let sort_datum = datum
                .as_deref()
                .and_then(Self::normalize_date_to_iso)
                .unwrap_or_else(|| "9999-12-31".to_string());

            rows_vec.push(RowData {
                id,
                suma_cents: Self::euros_to_cents(suma).max(0),
                current_cents: Self::euros_to_cents(preplatene).max(0),
                sort_datum,
                schvalene,
            });
        }

        rows_vec.sort_by(|a, b| a.sort_datum.cmp(&b.sort_datum).then_with(|| a.id.cmp(&b.id)));

        let annual_limit_cents = Self::employee_annual_limit_cents(conn, zam_id)?;

        let mut used_approved_cents: i64 = 0;
        let mut current_total_cents: i64 = 0;
        let mut recalculated_total_cents: i64 = 0;
        let mut affected_approved: i64 = 0;
        let mut updates: Vec<(i32, i64)> = Vec::new();

        for row in &rows_vec {
            if row.schvalene != "Schválené" {
                continue;
            }
            let requested_cents = Self::compute_55_percent_cents(row.suma_cents);
            let remaining_cents = (annual_limit_cents - used_approved_cents).max(0);
            let new_cents = requested_cents.min(remaining_cents);

            used_approved_cents += new_cents;
            current_total_cents += row.current_cents;
            recalculated_total_cents += new_cents;

            if new_cents != row.current_cents {
                affected_approved += 1;
                updates.push((row.id, new_cents));
            }
        }

        let remaining_after_approved = (annual_limit_cents - used_approved_cents).max(0);
        for row in &rows_vec {
            if row.schvalene == "Čakajúce" {
                let requested_cents = Self::compute_55_percent_cents(row.suma_cents);
                let new_cents = requested_cents.min(remaining_after_approved);
                if new_cents != row.current_cents {
                    updates.push((row.id, new_cents));
                }
            } else if row.schvalene == "Zamietnuté" && row.current_cents != 0 {
                updates.push((row.id, 0));
            }
        }

        let preview = RecalcPreview {
            affected_count: affected_approved,
            current_total: Self::cents_to_euros(current_total_cents),
            recalculated_total: Self::cents_to_euros(recalculated_total_cents),
        };
        Ok((preview, updates))
    }

    pub fn preview_recalculate_year(
        &self,
        kind: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<RecalcPreview, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        let (preview, _) = Self::compute_year_recalculation(&conn, table, zam_id, rok)?;
        Ok(preview)
    }

    pub fn recalculate_year_vouchers(
        &self,
        kind: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<i64, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let update_sql = match table {
            "Doklady" => "UPDATE Doklady SET Preplatene = ? WHERE ID = ?",
            "SportDoklady" => "UPDATE SportDoklady SET Preplatene = ? WHERE ID = ?",
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let (_, updates) = Self::compute_year_recalculation(&tx, table, zam_id, rok)?;
        let mut updated_count: i64 = 0;
        for (id, new_cents) in updates {
            let affected = tx.execute(
                update_sql,
                rusqlite::params![Self::cents_to_euros(new_cents), id],
            )?;
            updated_count += affected as i64;
        }
        tx.commit()?;
        Ok(updated_count)
    }

    fn aggregate_report(
        conn: &Connection,
        table: &str,
        rok: i32,
        mesiac: Option<i32>,
    ) -> Result<Vec<ReportRow>, DbError> {
        let sql = match table {
            "Doklady" => {
                "SELECT z.ID, z.Meno, z.Priezvisko, d.Preplatene, d.Datum
                 FROM Zamestnanci z
                 INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené'"
            }
            "SportDoklady" => {
                "SELECT z.ID, z.Meno, z.Priezvisko, d.Preplatene, d.Datum
                 FROM Zamestnanci z
                 INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené'"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let mut stmt = conn.prepare(sql)?;
        let mut rows = stmt.query([rok])?;
        let mut acc: HashMap<i32, (String, String, i64, i32)> = HashMap::new();

        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            let meno: String = row.get(1)?;
            let priezvisko: String = row.get(2)?;
            let preplatene: f64 = row.get::<_, Option<f64>>(3)?.unwrap_or(0.0);
            let datum: Option<String> = row.get(4)?;

            if let Some(target_month) = mesiac {
                let matches_month = datum
                    .as_deref()
                    .and_then(Self::normalize_date_to_iso)
                    .and_then(|iso| Self::parse_iso_year_month(&iso))
                    .is_some_and(|(y, m)| y == rok && m == target_month);
                if !matches_month {
                    continue;
                }
            }

            let cents = Self::euros_to_cents(preplatene);
            let entry = acc
                .entry(id)
                .or_insert_with(|| (meno, priezvisko, 0, 0));
            entry.2 += cents;
            entry.3 += 1;
        }

        let mut result: Vec<ReportRow> = acc
            .into_iter()
            .filter(|(_, (_, _, total_cents, _))| *total_cents > 0)
            .map(|(id, (meno, priezvisko, total_cents, doklady_count))| ReportRow {
                id,
                meno,
                priezvisko,
                total_preplatene: Self::cents_to_euros(total_cents),
                doklady_count,
            })
            .collect();

        result.sort_by(|a, b| {
            Self::slovak_cmp(&a.priezvisko, &b.priezvisko)
                .then_with(|| Self::slovak_cmp(&a.meno, &b.meno))
                .then_with(|| a.id.cmp(&b.id))
        });

        Ok(result)
    }

    /// Yearly report for Doklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_doklady_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "Doklady", rok, None)
    }

    /// Yearly report for SportDoklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_sport_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "SportDoklady", rok, None)
    }

    /// Monthly report for Doklady - filters by approved status and year/month parsed from Datum
    pub fn get_monthly_doklady_report(
        &self,
        rok: i32,
        mesiac: i32,
    ) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "Doklady", rok, Some(mesiac))
    }

    /// Monthly report for SportDoklady - filters by approved status and year/month parsed from Datum
    pub fn get_monthly_sport_report(
        &self,
        rok: i32,
        mesiac: i32,
    ) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "SportDoklady", rok, Some(mesiac))
    }

    /// Counts approved vouchers with Preplatene > 0 in `rok` whose Datum is missing
    /// or whose parsed year does not match `rok` (and are therefore excluded from monthly reports).
    pub fn get_monthly_report_excluded_count(&self, kind: &str, rok: i32) -> Result<i64, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let sql = match table {
            "Doklady" => {
                "SELECT Preplatene, Datum FROM Doklady WHERE Rok = ? AND Schvalene = 'Schválené'"
            }
            "SportDoklady" => {
                "SELECT Preplatene, Datum FROM SportDoklady WHERE Rok = ? AND Schvalene = 'Schválené'"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(sql)?;
        let mut rows = stmt.query([rok])?;
        let mut excluded: i64 = 0;

        while let Some(row) = rows.next()? {
            let preplatene: f64 = row.get::<_, Option<f64>>(0)?.unwrap_or(0.0);
            if Self::euros_to_cents(preplatene) <= 0 {
                continue;
            }
            let datum: Option<String> = row.get(1)?;
            let has_matching_year = datum
                .as_deref()
                .and_then(Self::normalize_date_to_iso)
                .and_then(|iso| Self::parse_iso_year_month(&iso))
                .is_some_and(|(y, _)| y == rok);
            if !has_matching_year {
                excluded += 1;
            }
        }

        Ok(excluded)
    }
}

#[cfg(test)]
mod db_tests;
