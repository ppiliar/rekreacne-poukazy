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

    pub(super) fn lock_file_path_for(db_path: &Path) -> PathBuf {
        let mut lock_os = OsString::from(db_path.as_os_str());
        lock_os.push(".lock");
        PathBuf::from(lock_os)
    }

    pub(super) fn acquire_instance_lock(db_path: &Path) -> Result<File, DbError> {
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


    pub(crate) fn configure_connection(conn: &Connection) -> SqliteResult<()> {
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;",
        )
    }

    pub(super) fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>, DbError> {
        self.conn.lock().map_err(|_| DbError::LockPoisoned)
    }
}

mod backup;
mod employees;
mod migrations;
mod reports;
mod sport_vouchers;
mod validation;
mod vouchers;

#[cfg(test)]
mod db_tests;
