mod db;
mod import;

use db::{
    Database, DbError, Doklad, RecalcPreview, ReportRow, Rok, SportChildProfile, SportDoklad,
    Zamestnanec,
};
use import::{
    ExportReportRow, ExtractedImport, ImportCommitResult, ImportFilePreview, extract_import_auto,
    extract_import_explicit, generate_employees_template_xlsx, generate_report_xlsx, parse_import_file,
};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

struct DbState(Result<Arc<Database>, String>);

impl DbState {
    fn get(&self) -> Result<Arc<Database>, String> {
        self.0.as_ref().map(Arc::clone).map_err(|e| e.clone())
    }

    fn checkpoint_and_close(&self) {
        if let Ok(db) = &self.0 {
            if let Err(err) = db.checkpoint_wal() {
                log::warn!("WAL checkpoint on exit failed: {}", err.technical_detail());
            } else {
                log::info!("Database WAL checkpoint completed on exit");
            }
        }
    }
}

struct PendingRestoreState(Arc<Mutex<Option<PathBuf>>>);

impl PendingRestoreState {
    fn new() -> Self {
        Self(Arc::new(Mutex::new(None)))
    }

    fn clone_inner(&self) -> Arc<Mutex<Option<PathBuf>>> {
        Arc::clone(&self.0)
    }

    #[cfg(test)]
    fn set(&self, path: Option<PathBuf>) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Interná chyba stavu obnovy zálohy.".to_string())?;
        *guard = path;
        Ok(())
    }

    #[cfg(test)]
    fn take(&self) -> Result<Option<PathBuf>, String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Interná chyba stavu obnovy zálohy.".to_string())?;
        Ok(guard.take())
    }
}

struct PendingImportState(Arc<Mutex<Option<PathBuf>>>);

impl PendingImportState {
    fn new() -> Self {
        Self(Arc::new(Mutex::new(None)))
    }

    fn clone_inner(&self) -> Arc<Mutex<Option<PathBuf>>> {
        Arc::clone(&self.0)
    }

    fn clear(&self) -> Result<(), String> {
        let mut guard = self.0.lock().map_err(|_| {
            log::error!("[cancel_import_employees] Pending import mutex poisoned");
            "Interná chyba stavu importu.".to_string()
        })?;
        *guard = None;
        Ok(())
    }

    #[cfg(test)]
    fn set(&self, path: Option<PathBuf>) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Interná chyba stavu importu.".to_string())?;
        *guard = path;
        Ok(())
    }

    #[cfg(test)]
    fn get_clone(&self) -> Result<Option<PathBuf>, String> {
        let guard = self
            .0
            .lock()
            .map_err(|_| "Interná chyba stavu importu.".to_string())?;
        Ok(guard.clone())
    }
}

fn build_import_preview(
    database: &Database,
    extracted: ExtractedImport,
    cmd: &str,
) -> Result<ImportFilePreview, String> {
    let total_rows = extracted.rows.len();
    let (rows, summary) = database
        .classify_employee_import(extracted.rows)
        .map_err(|e| map_cmd_err(cmd, e))?;

    Ok(ImportFilePreview {
        file_name: extracted.file_name,
        sheet_names: extracted.sheet_names,
        selected_sheet: extracted.selected_sheet,
        headers: extracted.headers,
        detected_meno_col: extracted.detected_meno_col,
        detected_priezvisko_col: extracted.detected_priezvisko_col,
        detected_uvazok_col: extracted.detected_uvazok_col,
        has_header_row: extracted.has_header_row,
        total_rows,
        rows,
        summary,
    })
}

fn map_cmd_err(cmd: &str, err: DbError) -> String {
    log::error!("[{cmd}] {}", err.technical_detail());
    err.to_string()
}

fn resolve_db_path_from_dir(base_dir: &Path) -> PathBuf {
    base_dir.join("rekredb.db")
}

fn resolve_db_path(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(feature = "portable")]
    {
        let _ = app_handle;
        // Prefer std::env::current_exe() for portability.
        // Tauri's executable_dir() can report "unknown path" in some environments.
        let exe_path = std::env::current_exe().map_err(|e| {
            log::error!("Failed to resolve current executable path: {e}");
            "Nepodarilo sa určiť priečinok aplikácie.".to_string()
        })?;
        let exe_dir = exe_path
            .parent()
            .ok_or_else(|| "Nepodarilo sa určiť priečinok aplikácie.".to_string())?;
        Ok(resolve_db_path_from_dir(exe_dir))
    }

    #[cfg(not(feature = "portable"))]
    {
        let data_dir = app_handle.path().app_data_dir().map_err(|e| {
            log::error!("Failed to resolve app_data_dir: {e}");
            "Nepodarilo sa určiť dátový priečinok aplikácie.".to_string()
        })?;
        Ok(resolve_db_path_from_dir(&data_dir))
    }
}

fn open_database_at(db_path: PathBuf) -> Result<Database, String> {
    if let Some(parent) = db_path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        if let Err(err) = std::fs::create_dir_all(parent) {
            log::error!(
                "Failed to create database parent directory {}: {}",
                parent.display(),
                err
            );
            return Err("Nepodarilo sa vytvoriť priečinok pre databázu.".to_string());
        }
    }

    Database::new(db_path.clone()).map_err(|err| {
        log::error!(
            "Failed to open database at {}: {}",
            db_path.display(),
            err.technical_detail()
        );

        match &err {
            DbError::AlreadyRunning | DbError::Migration(_) | DbError::Validation(_) => {
                err.to_string()
            }
            _ => {
                #[cfg(feature = "portable")]
                {
                    format!(
                        "Prenosná verzia nemôže vytvoriť alebo otvoriť databázu v priečinku {}. Presuňte aplikáciu do priečinka s oprávnením na zápis (napr. Pracovná plocha).",
                        db_path
                            .parent()
                            .unwrap_or(&db_path)
                            .display()
                    )
                }

                #[cfg(not(feature = "portable"))]
                {
                    err.to_string()
                }
            }
        }
    })
}

fn open_database(app_handle: &tauri::AppHandle) -> Result<Arc<Database>, String> {
    let db_path = resolve_db_path(app_handle)?;
    open_database_at(db_path).map(Arc::new)
}

fn sanitize_xlsx_filename(filename: &str) -> String {
    let base = Path::new(filename)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .trim();

    let cleaned: String = base
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control())
        .collect();
    let cleaned = cleaned.trim_matches(['.', ' ']);

    if cleaned.is_empty() {
        "export.xlsx".to_string()
    } else if cleaned.to_ascii_lowercase().ends_with(".xlsx") {
        cleaned.to_string()
    } else {
        format!("{cleaned}.xlsx")
    }
}

fn build_log_plugin(
    log_level: log::LevelFilter,
    target: tauri_plugin_log::Target,
) -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let mut builder = tauri_plugin_log::Builder::new()
        .level(log_level)
        .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
        .max_file_size(1_048_576)
        .clear_targets()
        .target(target);

    if cfg!(debug_assertions) {
        builder = builder.target(tauri_plugin_log::Target::new(
            tauri_plugin_log::TargetKind::Stdout,
        ));
    }

    builder.build()
}

fn log_startup_metadata() {
    let mode = if cfg!(feature = "portable") {
        "portable"
    } else {
        "installed"
    };
    log::info!(
        "Application startup: version={}, os={}, arch={}, mode={}",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH,
        mode
    );
}

fn install_panic_hook() {
    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic_info| {
        let location = panic_info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown".to_string());
        let payload = if let Some(s) = panic_info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = panic_info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "non-string panic payload".to_string()
        };
        log::error!("[panic] {payload} @ {location}");
        prev_hook(panic_info);
    }));
}

fn init_logging(app: &tauri::App) {
    let log_level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    };

    #[cfg(feature = "portable")]
    {
        if let Some(exe_dir) = std::env::current_exe()
            .ok()
            .and_then(|exe_path| exe_path.parent().map(|p| p.to_path_buf()))
        {
            let portable_target = tauri_plugin_log::Target::new(
                tauri_plugin_log::TargetKind::Folder {
                    path: exe_dir.clone(),
                    file_name: Some("support".into()),
                },
            );
            if app.handle().plugin(build_log_plugin(log_level, portable_target)).is_ok() {
                log_startup_metadata();
                log::info!("Logging to executable folder: {}", exe_dir.display());
                return;
            }
            eprintln!(
                "Failed to initialize portable logging in {}; falling back to OS log directory",
                exe_dir.display()
            );
        }
    }

    let fallback_target = tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
        file_name: Some("support".into()),
    });
    if let Err(err) = app.handle().plugin(build_log_plugin(log_level, fallback_target)) {
        eprintln!("Failed to initialize logging plugin: {err}");
        return;
    }

    log_startup_metadata();
    log::info!("Logging to OS log directory");
}

#[tauri::command]
fn add_zamestnanec(
    db: tauri::State<'_, DbState>,
    meno: String,
    priezvisko: String,
    uvazok_percent: Option<f64>,
) -> Result<(), String> {
    db.get()?
        .add_zamestnanec(&meno, &priezvisko, uvazok_percent)
        .map_err(|e| map_cmd_err("add_zamestnanec", e))
}

#[tauri::command]
fn edit_zamestnanec(
    db: tauri::State<'_, DbState>,
    id: i32,
    meno: String,
    priezvisko: String,
    uvazok_percent: Option<f64>,
) -> Result<(), String> {
    db.get()?
        .edit_zamestnanec(id, &meno, &priezvisko, uvazok_percent)
        .map_err(|e| map_cmd_err("edit_zamestnanec", e))
}

#[tauri::command]
fn archive_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .archive_zamestnanec(id)
        .map_err(|e| map_cmd_err("archive_zamestnanec", e))
}

#[tauri::command]
fn restore_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .restore_zamestnanec(id)
        .map_err(|e| map_cmd_err("restore_zamestnanec", e))
}

#[tauri::command]
fn remove_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .remove_zamestnanec(id)
        .map_err(|e| map_cmd_err("remove_zamestnanec", e))
}

#[tauri::command]
fn get_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<Zamestnanec, String> {
    db.get()?
        .get_zamestnanec(id)
        .map_err(|e| map_cmd_err("get_zamestnanec", e))
}

#[tauri::command]
fn get_zamestnanci(
    db: tauri::State<'_, DbState>,
    rok: Option<i32>,
) -> Result<Vec<Zamestnanec>, String> {
    db.get()?
        .get_zamestnanci(rok)
        .map_err(|e| map_cmd_err("get_zamestnanci", e))
}

#[tauri::command]
fn add_doklad(
    db: tauri::State<'_, DbState>,
    suma: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
    zam_id: i32,
) -> Result<(), String> {
    db.get()?
        .add_doklad(suma, &datum, &schvalene, &poznamka, rok, zam_id)
        .map_err(|e| map_cmd_err("add_doklad", e))
}

#[tauri::command]
fn update_doklad(
    db: tauri::State<'_, DbState>,
    id: i32,
    suma: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
) -> Result<(), String> {
    db.get()?
        .update_doklad(id, suma, &datum, &schvalene, &poznamka, rok)
        .map_err(|e| map_cmd_err("update_doklad", e))
}

#[tauri::command]
fn remove_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .remove_doklad(id)
        .map_err(|e| map_cmd_err("remove_doklad", e))
}

#[tauri::command]
fn get_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<Doklad, String> {
    db.get()?
        .get_doklad(id)
        .map_err(|e| map_cmd_err("get_doklad", e))
}

#[tauri::command]
fn get_doklady(
    db: tauri::State<'_, DbState>,
    zam_id: i32,
    rok: i32,
) -> Result<Vec<Doklad>, String> {
    db.get()?
        .get_doklady(zam_id, rok)
        .map_err(|e| map_cmd_err("get_doklady", e))
}

#[tauri::command]
fn get_roky(db: tauri::State<'_, DbState>) -> Result<Vec<Rok>, String> {
    db.get()?
        .get_roky()
        .map_err(|e| map_cmd_err("get_roky", e))
}

#[tauri::command]
fn get_sport_doklady(
    db: tauri::State<'_, DbState>,
    zam_id: i32,
    rok: i32,
) -> Result<Vec<SportDoklad>, String> {
    db.get()?
        .get_sport_doklady(zam_id, rok)
        .map_err(|e| map_cmd_err("get_sport_doklady", e))
}

#[tauri::command]
fn get_sport_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<SportDoklad, String> {
    db.get()?
        .get_sport_doklad(id)
        .map_err(|e| map_cmd_err("get_sport_doklad", e))
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
fn add_sport_doklad(
    db: tauri::State<'_, DbState>,
    suma: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
    zam_id: i32,
    dieta_meno: String,
    dieta_priezvisko: String,
    dieta_datum_narodenia: String,
    organizacia_nazov: String,
    obdobie_od: String,
    obdobie_do: String,
    clenstvo_6m: i32,
    trvaly_pobyt_sr: i32,
) -> Result<(), String> {
    db.get()?
        .add_sport_doklad(
            suma,
            &datum,
            &schvalene,
            &poznamka,
            rok,
            zam_id,
            &dieta_meno,
            &dieta_priezvisko,
            &dieta_datum_narodenia,
            &organizacia_nazov,
            &obdobie_od,
            &obdobie_do,
            clenstvo_6m,
            trvaly_pobyt_sr,
        )
        .map_err(|e| map_cmd_err("add_sport_doklad", e))
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
fn update_sport_doklad(
    db: tauri::State<'_, DbState>,
    id: i32,
    suma: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
    dieta_meno: String,
    dieta_priezvisko: String,
    dieta_datum_narodenia: String,
    organizacia_nazov: String,
    obdobie_od: String,
    obdobie_do: String,
    clenstvo_6m: i32,
    trvaly_pobyt_sr: i32,
) -> Result<(), String> {
    db.get()?
        .update_sport_doklad(
            id,
            suma,
            &datum,
            &schvalene,
            &poznamka,
            rok,
            &dieta_meno,
            &dieta_priezvisko,
            &dieta_datum_narodenia,
            &organizacia_nazov,
            &obdobie_od,
            &obdobie_do,
            clenstvo_6m,
            trvaly_pobyt_sr,
        )
        .map_err(|e| map_cmd_err("update_sport_doklad", e))
}

#[tauri::command]
fn remove_sport_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .remove_sport_doklad(id)
        .map_err(|e| map_cmd_err("remove_sport_doklad", e))
}

#[tauri::command]
fn get_sport_roky(db: tauri::State<'_, DbState>) -> Result<Vec<Rok>, String> {
    db.get()?
        .get_sport_roky()
        .map_err(|e| map_cmd_err("get_sport_roky", e))
}

#[tauri::command]
fn get_sport_child_profiles(
    db: tauri::State<'_, DbState>,
    zam_id: i32,
) -> Result<Vec<SportChildProfile>, String> {
    db.get()?
        .get_sport_child_profiles(zam_id)
        .map_err(|e| map_cmd_err("get_sport_child_profiles", e))
}

#[tauri::command]
fn preview_recalculate_year(
    db: tauri::State<'_, DbState>,
    kind: String,
    zam_id: i32,
    rok: i32,
) -> Result<RecalcPreview, String> {
    db.get()?
        .preview_recalculate_year(&kind, zam_id, rok)
        .map_err(|e| map_cmd_err("preview_recalculate_year", e))
}

#[tauri::command]
fn recalculate_year_vouchers(
    db: tauri::State<'_, DbState>,
    kind: String,
    zam_id: i32,
    rok: i32,
) -> Result<i64, String> {
    db.get()?
        .recalculate_year_vouchers(&kind, zam_id, rok)
        .map_err(|e| map_cmd_err("recalculate_year_vouchers", e))
}

#[tauri::command]
fn get_yearly_doklady_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_yearly_doklady_report(rok)
        .map_err(|e| map_cmd_err("get_yearly_doklady_report", e))
}

#[tauri::command]
fn get_yearly_sport_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_yearly_sport_report(rok)
        .map_err(|e| map_cmd_err("get_yearly_sport_report", e))
}

#[tauri::command]
fn get_monthly_doklady_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
    mesiac: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_monthly_doklady_report(rok, mesiac)
        .map_err(|e| map_cmd_err("get_monthly_doklady_report", e))
}

#[tauri::command]
fn get_monthly_sport_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
    mesiac: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_monthly_sport_report(rok, mesiac)
        .map_err(|e| map_cmd_err("get_monthly_sport_report", e))
}

#[tauri::command]
fn get_monthly_report_excluded_count(
    db: tauri::State<'_, DbState>,
    kind: String,
    rok: i32,
) -> Result<i64, String> {
    db.get()?
        .get_monthly_report_excluded_count(&kind, rok)
        .map_err(|e| map_cmd_err("get_monthly_report_excluded_count", e))
}

#[tauri::command]
async fn export_backup(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbState>,
) -> Result<Option<String>, String> {
    let database = db.get()?;
    tauri::async_runtime::spawn_blocking(move || {
        let today = database
            .local_today_iso()
            .unwrap_or_else(|_| "backup".to_string());
        let default_name = format!("rekredb_backup_{today}.db");

        let selected = app
            .dialog()
            .file()
            .set_title("Exportovať zálohu databázy")
            .set_file_name(&default_name)
            .add_filter("SQLite databáza", &["db"])
            .blocking_save_file();

        let Some(file_path) = selected else {
            return Ok(None);
        };

        let dest_path = file_path.into_path().map_err(|err| {
            log::error!("[export_backup] Invalid selected path: {err}");
            "Neplatná cieľová cesta pre zálohu.".to_string()
        })?;

        database
            .export_backup(&dest_path)
            .map_err(|e| map_cmd_err("export_backup", e))?;

        Ok(Some(dest_path.display().to_string()))
    })
    .await
    .map_err(|err| {
        log::error!("[export_backup] Worker task failed: {err}");
        "Export zálohy zlyhal.".to_string()
    })?
}

#[tauri::command]
async fn pick_restore_backup_file(
    app: tauri::AppHandle,
    pending: tauri::State<'_, PendingRestoreState>,
) -> Result<Option<String>, String> {
    let pending_arc = pending.clone_inner();
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Vybrať zálohu databázy")
            .add_filter("SQLite databáza", &["db"])
            .blocking_pick_file();

        let Some(file_path) = selected else {
            if let Ok(mut guard) = pending_arc.lock() {
                *guard = None;
            }
            return Ok(None);
        };

        let path = file_path.into_path().map_err(|err| {
            log::error!("[pick_restore_backup_file] Invalid selected path: {err}");
            "Vybraná cesta k zálohe nie je platná.".to_string()
        })?;

        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.display().to_string());

        let mut guard = pending_arc.lock().map_err(|_| {
            log::error!("[pick_restore_backup_file] Pending restore mutex poisoned");
            "Interná chyba výberu zálohy.".to_string()
        })?;
        *guard = Some(path);

        Ok(Some(file_name))
    })
    .await
    .map_err(|err| {
        log::error!("[pick_restore_backup_file] Worker task failed: {err}");
        "Výber záložného súboru zlyhal.".to_string()
    })?
}

#[tauri::command]
async fn restore_backup(
    db: tauri::State<'_, DbState>,
    pending: tauri::State<'_, PendingRestoreState>,
) -> Result<(), String> {
    let database = db.get()?;
    let pending_arc = pending.clone_inner();
    tauri::async_runtime::spawn_blocking(move || {
        let source_path = {
            let mut guard = pending_arc.lock().map_err(|_| {
                log::error!("[restore_backup] Pending restore mutex poisoned");
                "Interná chyba stavu obnovy zálohy.".to_string()
            })?;
            guard.take()
        };

        let Some(path) = source_path else {
            return Err("Najprv vyberte záložný súbor.".to_string());
        };

        database
            .restore_backup(&path)
            .map_err(|e| map_cmd_err("restore_backup", e))
    })
    .await
    .map_err(|err| {
        log::error!("[restore_backup] Worker task failed: {err}");
        "Obnova zálohy zlyhala.".to_string()
    })?
}

#[tauri::command]
async fn export_report_xlsx(
    app: tauri::AppHandle,
    filename: String,
    title: String,
    period: String,
    rows: Vec<ExportReportRow>,
) -> Result<Option<String>, String> {
    let safe_name = sanitize_xlsx_filename(&filename);
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Exportovať report do Excelu")
            .set_file_name(&safe_name)
            .add_filter("Excel", &["xlsx"])
            .blocking_save_file();

        let Some(file_path) = selected else {
            return Ok(None);
        };

        let dest_path = file_path.into_path().map_err(|err| {
            log::error!("[export_report_xlsx] Invalid selected path: {err}");
            "Neplatná cieľová cesta pre export reportu.".to_string()
        })?;

        let bytes = generate_report_xlsx(&title, &period, &rows);
        std::fs::write(&dest_path, bytes).map_err(|err| {
            log::error!(
                "[export_report_xlsx] Failed to write {}: {}",
                dest_path.display(),
                err
            );
            "Nepodarilo sa uložiť súbor Excel.".to_string()
        })?;

        log::info!("Exported report XLSX to {}", dest_path.display());
        Ok(Some(dest_path.display().to_string()))
    })
    .await
    .map_err(|err| {
        log::error!("[export_report_xlsx] Worker task failed: {err}");
        "Export reportu do Excelu zlyhal.".to_string()
    })?
}

#[tauri::command]
async fn pick_import_employees_file(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbState>,
    pending_import: tauri::State<'_, PendingImportState>,
) -> Result<Option<ImportFilePreview>, String> {
    let database = db.get()?;
    let pending_arc = pending_import.clone_inner();

    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Vybrať súbor na import zamestnancov")
            .add_filter("Tabuľky (Excel, CSV)", &["xlsx", "xls", "ods", "csv"])
            .blocking_pick_file();

        let Some(file_path) = selected else {
            return Ok(None);
        };

        let path = file_path.into_path().map_err(|err| {
            log::error!("[pick_import_employees_file] Invalid selected path: {err}");
            "Vybraná cesta k súboru nie je platná.".to_string()
        })?;

        let parsed = parse_import_file(&path, None).map_err(|err| {
            log::error!(
                "[pick_import_employees_file] Parse failed for {}: {err}",
                path.display()
            );
            err
        })?;
        let extracted = extract_import_auto(parsed).map_err(|err| {
            log::error!(
                "[pick_import_employees_file] Extract failed for {}: {err}",
                path.display()
            );
            err
        })?;
        let preview = build_import_preview(&database, extracted, "pick_import_employees_file")?;

        let mut guard = pending_arc.lock().map_err(|_| {
            log::error!("[pick_import_employees_file] Pending import mutex poisoned");
            "Interná chyba stavu importu.".to_string()
        })?;
        *guard = Some(path);

        Ok(Some(preview))
    })
    .await
    .map_err(|err| {
        log::error!("[pick_import_employees_file] Worker task failed: {err}");
        "Načítanie súboru na import zlyhalo.".to_string()
    })?
}

#[tauri::command]
async fn preview_import_employees(
    db: tauri::State<'_, DbState>,
    pending_import: tauri::State<'_, PendingImportState>,
    sheet_name: Option<String>,
    meno_col: usize,
    priezvisko_col: usize,
    uvazok_col: Option<usize>,
    has_header_row: bool,
) -> Result<ImportFilePreview, String> {
    let database = db.get()?;
    let pending_arc = pending_import.clone_inner();

    tauri::async_runtime::spawn_blocking(move || {
        let path = {
            let guard = pending_arc.lock().map_err(|_| {
                log::error!("[preview_import_employees] Pending import mutex poisoned");
                "Interná chyba stavu importu.".to_string()
            })?;
            guard.clone()
        }
        .ok_or_else(|| "Najprv vyberte súbor na import.".to_string())?;

        let parsed = parse_import_file(&path, sheet_name.as_deref()).map_err(|err| {
            log::error!(
                "[preview_import_employees] Parse failed for {}: {err}",
                path.display()
            );
            err
        })?;
        let extracted = extract_import_explicit(
            parsed,
            meno_col,
            priezvisko_col,
            uvazok_col,
            has_header_row,
        )
        .map_err(|err| {
            log::error!(
                "[preview_import_employees] Extract failed for {}: {err}",
                path.display()
            );
            err
        })?;

        build_import_preview(&database, extracted, "preview_import_employees")
    })
    .await
    .map_err(|err| {
        log::error!("[preview_import_employees] Worker task failed: {err}");
        "Aktualizácia náhľadu importu zlyhala.".to_string()
    })?
}

fn validate_import_commit_columns(
    meno_col: usize,
    priezvisko_col: usize,
    uvazok_col: Option<usize>,
) -> Result<(), String> {
    if meno_col == priezvisko_col {
        return Err("Stĺpec pre meno a priezvisko nemôže byť rovnaký.".to_string());
    }
    if uvazok_col == Some(meno_col) || uvazok_col == Some(priezvisko_col) {
        return Err("Stĺpec pre úväzok sa musí líšiť od mena a priezviska.".to_string());
    }
    Ok(())
}

#[tauri::command]
async fn commit_import_employees(
    db: tauri::State<'_, DbState>,
    pending_import: tauri::State<'_, PendingImportState>,
    sheet_name: Option<String>,
    meno_col: usize,
    priezvisko_col: usize,
    uvazok_col: Option<usize>,
    has_header_row: bool,
) -> Result<ImportCommitResult, String> {
    validate_import_commit_columns(meno_col, priezvisko_col, uvazok_col)?;
    let database = db.get()?;
    let pending_arc = pending_import.clone_inner();

    tauri::async_runtime::spawn_blocking(move || {
        let path = {
            let guard = pending_arc.lock().map_err(|_| {
                log::error!("[commit_import_employees] Pending import mutex poisoned");
                "Interná chyba stavu importu.".to_string()
            })?;
            guard.clone()
        }
        .ok_or_else(|| "Najprv vyberte súbor na import.".to_string())?;

        let parsed = parse_import_file(&path, sheet_name.as_deref()).map_err(|err| {
            log::error!(
                "[commit_import_employees] Parse failed for {}: {err}",
                path.display()
            );
            err
        })?;
        let extracted = extract_import_explicit(
            parsed,
            meno_col,
            priezvisko_col,
            uvazok_col,
            has_header_row,
        )
        .map_err(|err| {
            log::error!(
                "[commit_import_employees] Extract failed for {}: {err}",
                path.display()
            );
            err
        })?;

        let result = database
            .import_zamestnanci(extracted.rows)
            .map_err(|e| map_cmd_err("commit_import_employees", e))?;

        if let Ok(mut guard) = pending_arc.lock() {
            *guard = None;
        }

        log::info!(
            "Imported {} employees from {} (skipped: active={}, archived={}, in_file={}, invalid={})",
            result.imported_count,
            path.display(),
            result.skipped_duplicate_active,
            result.skipped_duplicate_archived,
            result.skipped_duplicate_in_file,
            result.skipped_invalid
        );

        Ok(result)
    })
    .await
    .map_err(|err| {
        log::error!("[commit_import_employees] Worker task failed: {err}");
        "Import zamestnancov zlyhal.".to_string()
    })?
}

#[tauri::command]
fn cancel_import_employees(
    pending_import: tauri::State<'_, PendingImportState>,
) -> Result<(), String> {
    pending_import.clear()
}

#[tauri::command]
async fn export_employees_template(app: tauri::AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Uložiť šablónu na import zamestnancov")
            .set_file_name("sablona_zamestnanci.xlsx")
            .add_filter("Excel", &["xlsx"])
            .blocking_save_file();

        let Some(file_path) = selected else {
            return Ok(None);
        };

        let dest_path = file_path.into_path().map_err(|err| {
            log::error!("[export_employees_template] Invalid selected path: {err}");
            "Neplatná cieľová cesta pre šablónu.".to_string()
        })?;

        let bytes = generate_employees_template_xlsx();
        std::fs::write(&dest_path, bytes).map_err(|err| {
            log::error!(
                "[export_employees_template] Failed to write {}: {err}",
                dest_path.display()
            );
            "Nepodarilo sa uložiť šablónu Excel.".to_string()
        })?;

        log::info!("Exported employee import template to {}", dest_path.display());
        Ok(Some(dest_path.display().to_string()))
    })
    .await
    .map_err(|err| {
        log::error!("[export_employees_template] Worker task failed: {err}");
        "Uloženie šablóny zlyhalo.".to_string()
    })?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_hook();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            init_logging(app);

            let db_result = open_database(app.handle());
            match &db_result {
                Ok(db) => {
                    let path_display = db
                        .db_path()
                        .map(|p| p.display().to_string())
                        .unwrap_or_else(|| "<in-memory>".to_string());
                    let schema_ver = db.schema_version().unwrap_or(-1);
                    log::info!(
                        "Database initialized: path={}, schema_version={}",
                        path_display,
                        schema_ver
                    );
                }
                Err(e) => log::error!("Failed to initialize database: {e}"),
            }
            app.manage(DbState(db_result));
            app.manage(PendingRestoreState::new());
            app.manage(PendingImportState::new());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            add_zamestnanec,
            edit_zamestnanec,
            archive_zamestnanec,
            restore_zamestnanec,
            remove_zamestnanec,
            get_zamestnanec,
            get_zamestnanci,
            add_doklad,
            update_doklad,
            remove_doklad,
            get_doklad,
            get_doklady,
            get_roky,
            get_sport_doklady,
            get_sport_doklad,
            add_sport_doklad,
            update_sport_doklad,
            remove_sport_doklad,
            get_sport_roky,
            get_sport_child_profiles,
            preview_recalculate_year,
            recalculate_year_vouchers,
            get_yearly_doklady_report,
            get_yearly_sport_report,
            get_monthly_doklady_report,
            get_monthly_sport_report,
            get_monthly_report_excluded_count,
            export_backup,
            pick_restore_backup_file,
            restore_backup,
            export_report_xlsx,
            pick_import_employees_file,
            preview_import_employees,
            commit_import_employees,
            cancel_import_employees,
            export_employees_template,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(db_state) = app_handle.try_state::<DbState>() {
                db_state.checkpoint_and_close();
            }
        }
    });
}

#[cfg(test)]
mod lib_tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn create_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "rekre-lib-{label}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn db_state_returns_ok_and_propagates_init_error() {
        let err_state = DbState(Err("Init failed".to_string()));
        assert_eq!(err_state.get().err().as_deref(), Some("Init failed"));
        // Calling checkpoint_and_close on an errored state is a safe no-op.
        err_state.checkpoint_and_close();

        let dir = create_temp_dir("db-state");
        let db_path = resolve_db_path_from_dir(&dir);
        let db = open_database_at(db_path.clone()).unwrap();
        let ok_state = DbState(Ok(Arc::new(db)));
        let fetched = ok_state.get().unwrap();
        assert_eq!(fetched.db_path(), Some(db_path.as_path()));
        assert_eq!(fetched.schema_version().unwrap(), db::LATEST_SCHEMA_VERSION);
        ok_state.checkpoint_and_close();

        drop(fetched);
        drop(ok_state);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_db_path_from_dir_appends_rekredb_filename() {
        let dir = PathBuf::from("sample_dir");
        assert_eq!(resolve_db_path_from_dir(&dir), dir.join("rekredb.db"));
    }

    #[test]
    fn open_database_at_enforces_single_instance_lock() {
        let dir = create_temp_dir("lock");
        let db_path = resolve_db_path_from_dir(&dir);

        let first = open_database_at(db_path.clone()).unwrap();
        let second_err = open_database_at(db_path.clone()).err().unwrap();
        assert_eq!(second_err, "Aplikácia je už spustená pre túto databázu.");

        drop(first);
        // After dropping first instance, opening succeeds again.
        let reopened = open_database_at(db_path).unwrap();
        drop(reopened);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pending_restore_state_stores_and_takes_once() {
        let state = PendingRestoreState::new();
        assert_eq!(state.take().unwrap(), None);

        let path = PathBuf::from("backup.db");
        state.set(Some(path.clone())).unwrap();
        assert_eq!(state.take().unwrap(), Some(path));
        // Second take returns None (one-shot consumption).
        assert_eq!(state.take().unwrap(), None);
    }

    #[test]
    fn pending_import_state_stores_and_clears() {
        let state = PendingImportState::new();
        assert_eq!(state.get_clone().unwrap(), None);

        let path = PathBuf::from("employees.xlsx");
        state.set(Some(path.clone())).unwrap();
        assert_eq!(state.get_clone().unwrap(), Some(path));

        state.clear().unwrap();
        assert_eq!(state.get_clone().unwrap(), None);
    }

    #[test]
    fn validate_import_commit_columns_rejects_equal_and_colliding_indices() {
        assert_eq!(
            validate_import_commit_columns(0, 0, None).unwrap_err(),
            "Stĺpec pre meno a priezvisko nemôže byť rovnaký."
        );
        assert_eq!(
            validate_import_commit_columns(0, 1, Some(0)).unwrap_err(),
            "Stĺpec pre úväzok sa musí líšiť od mena a priezviska."
        );
        assert_eq!(
            validate_import_commit_columns(0, 1, Some(1)).unwrap_err(),
            "Stĺpec pre úväzok sa musí líšiť od mena a priezviska."
        );
        assert!(validate_import_commit_columns(0, 1, None).is_ok());
        assert!(validate_import_commit_columns(0, 1, Some(2)).is_ok());
    }

    #[test]
    fn sanitize_xlsx_filename_strips_paths_and_enforces_xlsx_extension() {
        assert_eq!(sanitize_xlsx_filename("report_2025"), "report_2025.xlsx");
        assert_eq!(sanitize_xlsx_filename("report.xlsx"), "report.xlsx");
        assert_eq!(
            sanitize_xlsx_filename("../evil/dir\\my:report?.xlsx"),
            "myreport.xlsx"
        );
        assert_eq!(sanitize_xlsx_filename("   "), "export.xlsx");
    }
}
