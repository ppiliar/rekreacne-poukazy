use rusqlite::{Connection, OpenFlags, Result as SqliteResult, TransactionBehavior};
use rusqlite_migration::{M, Migrations};
use std::ffi::OsString;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_PREPLATENIE_CENTS: i64 = 27_500;
const PREPLATENIE_RATE_PERCENT: i64 = 55;
pub(crate) const LATEST_SCHEMA_VERSION: i32 = 2;
const MAX_PRE_MIGRATION_BACKUPS: usize = 3;
const MAX_DAILY_BACKUPS: usize = 5;
const MAX_PRE_RESTORE_BACKUPS: usize = 3;

#[derive(Debug)]
pub enum DbError {
    AlreadyExists,
    ArchivedExists,
    NotFound,
    Validation(String),
    LockPoisoned,
    Io(std::io::Error),
    Sqlite(rusqlite::Error),
}

impl fmt::Display for DbError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DbError::AlreadyExists => write!(f, "Employee already exists"),
            DbError::ArchivedExists => write!(f, "Employee already exists in archive"),
            DbError::NotFound => write!(f, "Record not found"),
            DbError::Validation(msg) => write!(f, "{msg}"),
            DbError::LockPoisoned => write!(f, "Database lock poisoned"),
            DbError::Io(err) => write!(f, "I/O error: {err}"),
            DbError::Sqlite(err) => write!(f, "{err}"),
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
    #[serde(rename = "DokladyCount")]
    pub doklady_count: i64,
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
pub struct ZamestnanecReportRow {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Meno")]
    pub meno: String,
    #[serde(rename = "Priezvisko")]
    pub priezvisko: String,
    #[serde(rename = "TotalSuma")]
    pub total_suma: f64,
    #[serde(rename = "TotalPreplatene")]
    pub total_preplatene: f64,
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

pub struct Database {
    conn: Mutex<Connection>,
    db_path: Option<PathBuf>,
}

impl Database {
    pub fn new(db_path: PathBuf) -> Result<Self, DbError> {
        let existed_with_data = db_path.exists()
            && std::fs::metadata(&db_path)
                .map(|m| m.len() > 0)
                .unwrap_or(false);

        let mut conn = Connection::open(&db_path)?;
        let current_version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

        if existed_with_data && current_version < LATEST_SCHEMA_VERSION {
            Self::create_pre_migration_backup(
                &conn,
                &db_path,
                current_version,
                LATEST_SCHEMA_VERSION,
            )?;
        }

        Self::configure_connection(&conn)?;
        Self::run_migrations(&mut conn)?;
        let db = Database {
            conn: Mutex::new(conn),
            db_path: Some(db_path),
        };
        if let Err(err) = db.maybe_create_daily_backup() {
            log::warn!("Skipping automatic daily backup: {err}");
        }
        Ok(db)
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

        conn.execute("VACUUM INTO ?1", [backup_path.to_string_lossy().as_ref()])?;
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

        let today: String = conn.query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))?;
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

        let check_conn = Connection::open_with_flags(
            source_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|err| {
            DbError::Validation(format!("Vybraný súbor nie je platná SQLite databáza: {err}"))
        })?;

        let integrity: String = check_conn
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .map_err(|err| {
                DbError::Validation(format!("Vybraný súbor nie je platná SQLite databáza: {err}"))
            })?;
        if integrity != "ok" {
            return Err(DbError::Validation(format!(
                "Kontrola integrity zálohy zlyhala: {integrity}"
            )));
        }

        for table in ["Zamestnanci", "Doklady", "SportDoklady"] {
            let exists: bool = check_conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
                [table],
                |row| row.get(0),
            )?;
            if !exists {
                return Err(DbError::Validation(format!(
                    "Vybraná záloha neobsahuje požadovanú tabuľku {table}."
                )));
            }
        }
        drop(check_conn);

        let mut conn = self.lock_conn()?;
        let pre_restore_backup = Self::create_timestamped_backup(
            &conn,
            db_path,
            "rekredb-pre-restore",
            "rekredb-pre-restore-",
            MAX_PRE_RESTORE_BACKUPS,
        )?;

        // Release Windows file locks on db_path before deleting sidecars and overwriting it.
        *conn = Connection::open_in_memory()?;

        let reopen_result = (|| -> Result<Connection, DbError> {
            Self::remove_wal_sidecars(db_path);
            std::fs::copy(source_path, db_path)?;
            let mut restored = Connection::open(db_path)?;
            Self::configure_connection(&restored)?;
            Self::run_migrations(&mut restored)?;
            Ok(restored)
        })();

        match reopen_result {
            Ok(restored) => {
                *conn = restored;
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
                    err,
                    pre_restore_backup.display()
                );
                Self::remove_wal_sidecars(db_path);
                if std::fs::copy(&pre_restore_backup, db_path).is_ok() {
                    if let Ok(mut rolled_back) = Connection::open(db_path) {
                        let _ = Self::configure_connection(&rolled_back);
                        let _ = Self::run_migrations(&mut rolled_back);
                        *conn = rolled_back;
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

        let mut backups: Vec<(std::time::SystemTime, String, PathBuf)> = entries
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
                let modified = entry
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(UNIX_EPOCH);
                Some((modified, name, path))
            })
            .collect();

        if backups.len() <= max_keep {
            return;
        }

        backups.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
        for (_, _, old_path) in backups.into_iter().skip(max_keep) {
            let _ = std::fs::remove_file(old_path);
        }
    }

    pub(crate) fn configure_connection(conn: &Connection) -> SqliteResult<()> {
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA journal_mode = WAL;",
        )
    }

    fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>, DbError> {
        self.conn.lock().map_err(|_| DbError::LockPoisoned)
    }

    fn run_migrations(conn: &mut Connection) -> SqliteResult<()> {
        let migrations = Self::schema_migrations();
        migrations.to_latest(conn).map_err(|e| {
            rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(e.to_string())))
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

        // Handle datetime/timestamp values by keeping only date part.
        if let Some((date_part, _)) = value.split_once('T') {
            value = date_part;
        }
        if let Some((date_part, _)) = value.split_once(' ') {
            value = date_part;
        }
        value = value.trim();

        let parse_parts = |parts: Vec<&str>| -> Option<String> {
            if parts.len() != 3 {
                return None;
            }

            let (year, month, day) = if parts[0].len() == 4 {
                // YYYY-M-D
                (
                    parts[0].parse::<i32>().ok()?,
                    parts[1].parse::<u32>().ok()?,
                    parts[2].parse::<u32>().ok()?,
                )
            } else if parts[2].len() == 4 {
                // D-M-YYYY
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
        };

        if value.contains('/') {
            if let Some(iso) = parse_parts(value.split('/').collect()) {
                return Some(iso);
            }
        }

        if value.contains('.') {
            if let Some(iso) = parse_parts(value.split('.').collect()) {
                return Some(iso);
            }
        }

        if value.contains('-') {
            if let Some(iso) = parse_parts(value.split('-').collect()) {
                return Some(iso);
            }
        }

        None
    }

    fn validate_optional_date(datum: &str, field_name: &str) -> Result<Option<String>, DbError> {
        let trimmed = datum.trim();
        if trimmed.is_empty() || trimmed == "-" {
            return Ok(None);
        }

        Self::normalize_date_to_iso(trimmed)
            .map(Some)
            .ok_or_else(|| DbError::Validation(format!("Invalid date for {field_name}")))
    }

    fn validate_suma_cents(suma: f64) -> Result<i64, DbError> {
        if !suma.is_finite() || suma <= 0.0 || suma > 1_000_000_000.0 {
            return Err(DbError::Validation("Suma must be a positive finite number".into()));
        }

        let cents = (suma * 100.0).round() as i64;
        if cents <= 0 {
            return Err(DbError::Validation("Suma must be greater than 0.00".into()));
        }

        Ok(cents)
    }

    fn cents_to_euros(cents: i64) -> f64 {
        (cents as f64) / 100.0
    }

    pub(crate) fn compute_55_percent_cents(suma_cents: i64) -> i64 {
        (suma_cents * PREPLATENIE_RATE_PERCENT + 50) / 100
    }

    fn validate_schvalene(schvalene: &str) -> Result<&str, DbError> {
        let trimmed = schvalene.trim();
        match trimmed {
            "Schválené" | "Čakajúce" | "Zamietnuté" => Ok(trimmed),
            _ => Err(DbError::Validation("Invalid approval status".into())),
        }
    }

    fn validate_rok(rok: i32) -> Result<i32, DbError> {
        if (1900..=2100).contains(&rok) {
            Ok(rok)
        } else {
            Err(DbError::Validation("Year must be between 1900 and 2100".into()))
        }
    }

    fn validate_mesiac(mesiac: i32) -> Result<i32, DbError> {
        if (1..=12).contains(&mesiac) {
            Ok(mesiac)
        } else {
            Err(DbError::Validation("Month must be between 1 and 12".into()))
        }
    }

    fn validate_flag(value: i32, field_name: &str) -> Result<i32, DbError> {
        match value {
            0 | 1 => Ok(value),
            _ => Err(DbError::Validation(format!("{field_name} must be 0 or 1"))),
        }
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
            _ => return Err(DbError::Validation("Unknown voucher table".into())),
        };

        let remaining_cents = (MAX_PREPLATENIE_CENTS - used_cents).max(0);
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
            return Err(DbError::Validation(
                "Cannot add voucher for archived employee".into(),
            ));
        }
        Ok(())
    }

    pub fn add_zamestnanec(&self, meno: &str, priezvisko: &str) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation("Name and surname are required".into()));
        }

        let conn = self.lock_conn()?;
        match Self::employee_exists(&conn, meno, priezvisko, None)? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        conn.execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES (?, ?)",
            [meno, priezvisko],
        )?;

        Ok(())
    }

    pub fn edit_zamestnanec(&self, id: i32, meno: &str, priezvisko: &str) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation("Name and surname are required".into()));
        }

        let conn = self.lock_conn()?;
        match Self::employee_exists(&conn, meno, priezvisko, Some(id))? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        let affected = conn.execute(
            "UPDATE Zamestnanci SET Meno=?, Priezvisko=? WHERE ID=?",
            rusqlite::params![meno, priezvisko, id],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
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
        let conn = self.lock_conn()?;
        let exists: bool = conn
            .query_row("SELECT 1 FROM Zamestnanci WHERE ID=?", [id], |_| Ok(true))
            .map_err(DbError::from)
            .or_else(|err| match err {
                DbError::NotFound => Ok(false),
                other => Err(other),
            })?;
        if !exists {
            return Err(DbError::NotFound);
        }

        let voucher_count: i64 = conn.query_row(
            "SELECT (SELECT COUNT(*) FROM Doklady WHERE ZAM_ID = ?) + (SELECT COUNT(*) FROM SportDoklady WHERE ZAM_ID = ?)",
            rusqlite::params![id, id],
            |row| row.get(0),
        )?;
        if voucher_count > 0 {
            return Err(DbError::Validation(
                "Employee has vouchers and cannot be deleted; archive instead".into(),
            ));
        }

        let affected = conn.execute("DELETE FROM Zamestnanci WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    pub fn get_zamestnanec(&self, id: i32) -> Result<Zamestnanec, DbError> {
        let conn = self.lock_conn()?;
        let row = conn.query_row(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount
             FROM Zamestnanci z WHERE z.ID=?",
            [id],
            |row| {
                Ok(Zamestnanec {
                    id: row.get(0)?,
                    meno: row.get(1)?,
                    priezvisko: row.get(2)?,
                    archivovany: row.get(3)?,
                    doklady_count: row.get(4)?,
                })
            },
        )?;
        Ok(row)
    }

    pub fn get_zamestnanci(&self) -> Result<Vec<Zamestnanec>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount
             FROM Zamestnanci z",
        )?;

        let zamestnanci = stmt.query_map([], |row| {
            Ok(Zamestnanec {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                archivovany: row.get(3)?,
                doklady_count: row.get(4)?,
            })
        })?;

        let result = zamestnanci.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_zamestnanci_report(&self, rok: i32) -> Result<Vec<ZamestnanecReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(COALESCE(d.Suma, 0)), 0) AS TotalSuma, \
                COALESCE(SUM(COALESCE(d.Preplatene, 0)), 0) AS TotalPreplatene \
            FROM Zamestnanci z \
            LEFT JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené' \
            GROUP BY z.ID, z.Meno, z.Priezvisko \
            ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE",
        )?;

        let rows = stmt.query_map([rok], |row| {
            Ok(ZamestnanecReportRow {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                total_suma: row.get(3)?,
                total_preplatene: row.get(4)?,
            })
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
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
        let normalized_datum = Self::validate_optional_date(datum, "Datum")?;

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
        let normalized_datum = Self::validate_optional_date(datum, "Datum")?;

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let zam_id: i32 = tx.query_row("SELECT ZAM_ID FROM Doklady WHERE ID=?", [id], |row| row.get(0))?;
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
        let conn = self.lock_conn()?;
        let affected = conn.execute("DELETE FROM Doklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    fn map_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<Doklad> {
        Ok(Doklad {
            id: row.get(0)?,
            suma: row.get(1)?,
            preplatene: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            datum: row.get::<_, Option<String>>(3)?.unwrap_or_else(|| "-".to_string()),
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
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Clenstvo6M")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "TrvalyPobytSR")?;

        let normalized_datum = Self::validate_optional_date(datum, "Datum")?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "DietaDatumNarodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "ObdobieOd")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "ObdobieDo")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation("ObdobieOd must not be after ObdobieDo".into()));
            }
        }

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
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Clenstvo6M")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "TrvalyPobytSR")?;

        let normalized_datum = Self::validate_optional_date(datum, "Datum")?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "DietaDatumNarodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "ObdobieOd")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "ObdobieDo")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation("ObdobieOd must not be after ObdobieDo".into()));
            }
        }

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
            Some(id),
        )?;

        let affected = tx.execute(
            "UPDATE SportDoklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=?, ZAM_ID=?, DietaMeno=?, DietaPriezvisko=?, DietaDatumNarodenia=?, OrganizaciaNazov=?, ObdobieOd=?, ObdobieDo=?, Clenstvo6M=?, TrvalyPobytSR=? WHERE ID=?",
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
        let conn = self.lock_conn()?;
        let affected = conn.execute("DELETE FROM SportDoklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    fn map_sport_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<SportDoklad> {
        Ok(SportDoklad {
            id: row.get(0)?,
            suma: row.get(1)?,
            preplatene: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            datum: row.get::<_, Option<String>>(3)?.unwrap_or_else(|| "-".to_string()),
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

    /// Yearly report for Doklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_doklady_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené' \
            GROUP BY z.ID, z.Meno, z.Priezvisko \
            HAVING TotalPreplatene > 0 \
            ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE",
        )?;

        let rows = stmt.query_map([rok], |row| {
            Ok(ReportRow {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                total_preplatene: row.get(3)?,
                doklady_count: row.get(4)?,
            })
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// Yearly report for SportDoklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_sport_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené' \
            GROUP BY z.ID, z.Meno, z.Priezvisko \
            HAVING TotalPreplatene > 0 \
            ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE",
        )?;

        let rows = stmt.query_map([rok], |row| {
            Ok(ReportRow {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                total_preplatene: row.get(3)?,
                doklady_count: row.get(4)?,
            })
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    fn monthly_report_query(table: &str) -> &'static str {
        match table {
            "Doklady" => {
                "SELECT \
                    z.ID, z.Meno, z.Priezvisko, \
                    COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                    COUNT(d.ID) AS DokladyCount \
                FROM Zamestnanci z \
                INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené' \
                WHERE d.Datum IS NOT NULL AND ( \
                    (TRIM(d.Datum) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' \
                        AND CAST(strftime('%Y', SUBSTR(TRIM(d.Datum), 1, 10)) AS INTEGER) = ? \
                        AND CAST(strftime('%m', SUBSTR(TRIM(d.Datum), 1, 10)) AS INTEGER) = ?) \
                    OR (REPLACE(TRIM(d.Datum), '/', '.') GLOB '[0-9]*.[0-9]*.[0-9][0-9][0-9][0-9]' \
                        AND NOT (REPLACE(REPLACE(TRIM(d.Datum), '/', '.'), '.', '') GLOB '*[^0-9]*') \
                        AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1, INSTR(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1), '.') - 1) AS INTEGER) = ? \
                        AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), LENGTH(REPLACE(TRIM(d.Datum), '/', '.')) - 3, 4) AS INTEGER) = ?) \
                ) \
                GROUP BY z.ID, z.Meno, z.Priezvisko \
                HAVING TotalPreplatene > 0 \
                ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE"
            }
            _ => {
                "SELECT \
                    z.ID, z.Meno, z.Priezvisko, \
                    COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                    COUNT(d.ID) AS DokladyCount \
                FROM Zamestnanci z \
                INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené' \
                WHERE d.Datum IS NOT NULL AND ( \
                    (TRIM(d.Datum) GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' \
                        AND CAST(strftime('%Y', SUBSTR(TRIM(d.Datum), 1, 10)) AS INTEGER) = ? \
                        AND CAST(strftime('%m', SUBSTR(TRIM(d.Datum), 1, 10)) AS INTEGER) = ?) \
                    OR (REPLACE(TRIM(d.Datum), '/', '.') GLOB '[0-9]*.[0-9]*.[0-9][0-9][0-9][0-9]' \
                        AND NOT (REPLACE(REPLACE(TRIM(d.Datum), '/', '.'), '.', '') GLOB '*[^0-9]*') \
                        AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1, INSTR(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1), '.') - 1) AS INTEGER) = ? \
                        AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), LENGTH(REPLACE(TRIM(d.Datum), '/', '.')) - 3, 4) AS INTEGER) = ?) \
                ) \
                GROUP BY z.ID, z.Meno, z.Priezvisko \
                HAVING TotalPreplatene > 0 \
                ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE"
            }
        }
    }

    /// Monthly report for Doklady - filters by approved status and year/month extracted from Datum field
    pub fn get_monthly_doklady_report(&self, rok: i32, mesiac: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(Self::monthly_report_query("Doklady"))?;

        let rows = stmt.query_map(rusqlite::params![rok, rok, mesiac, mesiac, rok], |row| {
            Ok(ReportRow {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                total_preplatene: row.get(3)?,
                doklady_count: row.get(4)?,
            })
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// Monthly report for SportDoklady - filters by approved status and year/month extracted from Datum field
    pub fn get_monthly_sport_report(&self, rok: i32, mesiac: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(Self::monthly_report_query("SportDoklady"))?;

        let rows = stmt.query_map(rusqlite::params![rok, rok, mesiac, mesiac, rok], |row| {
            Ok(ReportRow {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
                total_preplatene: row.get(3)?,
                doklady_count: row.get(4)?,
            })
        })?;

        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }
}

#[cfg(test)]
mod db_tests;
