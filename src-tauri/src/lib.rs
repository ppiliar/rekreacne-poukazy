mod db;

use db::{Database, Doklad, ReportRow, Rok, SportDoklad, Zamestnanec, ZamestnanecReportRow};
use tauri::Manager;

struct DbState(Result<Database, String>);

impl DbState {
    fn get(&self) -> Result<&Database, String> {
        self.0.as_ref().map_err(|e| e.clone())
    }
}

fn resolve_db_path(app_handle: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    #[cfg(feature = "portable")]
    {
        let _ = app_handle;
        // Prefer std::env::current_exe() for portability.
        // Tauri's executable_dir() can report "unknown path" in some environments.
        let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe_dir = exe_path
            .parent()
            .ok_or("Failed to resolve executable directory")?
            .to_path_buf();
        Ok(exe_dir.join("rekredb.db"))
    }

    #[cfg(not(feature = "portable"))]
    {
        let data_dir = app_handle
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?;
        Ok(data_dir.join("rekredb.db"))
    }
}

fn open_database(app_handle: &tauri::AppHandle) -> Result<Database, String> {
    let db_path = resolve_db_path(app_handle)?;

    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    Database::new(db_path.clone()).map_err(|e| {
        #[cfg(feature = "portable")]
        {
            format!(
                "Portable build cannot create/open database at {}. Move the app to a writable folder (e.g. Desktop). Original error: {}",
                db_path.display(),
                e
            )
        }

        #[cfg(not(feature = "portable"))]
        {
            e.to_string()
        }
    })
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
                log::info!("Application startup");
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

    log::info!("Application startup");
    log::info!("Logging to OS log directory");
}

#[tauri::command]
fn add_zamestnanec(
    db: tauri::State<'_, DbState>,
    meno: String,
    priezvisko: String,
) -> Result<(), String> {
    db.get()?
        .add_zamestnanec(&meno, &priezvisko)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn edit_zamestnanec(
    db: tauri::State<'_, DbState>,
    id: i32,
    meno: String,
    priezvisko: String,
) -> Result<(), String> {
    db.get()?
        .edit_zamestnanec(id, &meno, &priezvisko)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn archive_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .archive_zamestnanec(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn restore_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .restore_zamestnanec(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .remove_zamestnanec(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanec(db: tauri::State<'_, DbState>, id: i32) -> Result<Zamestnanec, String> {
    db.get()?.get_zamestnanec(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanci(db: tauri::State<'_, DbState>) -> Result<Vec<Zamestnanec>, String> {
    db.get()?.get_zamestnanci().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanci_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
) -> Result<Vec<ZamestnanecReportRow>, String> {
    db.get()?
        .get_zamestnanci_report(rok)
        .map_err(|e| e.to_string())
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
        .map_err(|e| e.to_string())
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
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?.remove_doklad(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<Doklad, String> {
    db.get()?.get_doklad(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_doklady(
    db: tauri::State<'_, DbState>,
    zam_id: i32,
    rok: i32,
) -> Result<Vec<Doklad>, String> {
    db.get()?.get_doklady(zam_id, rok).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_roky(db: tauri::State<'_, DbState>) -> Result<Vec<Rok>, String> {
    db.get()?.get_roky().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sport_doklady(
    db: tauri::State<'_, DbState>,
    zam_id: i32,
    rok: i32,
) -> Result<Vec<SportDoklad>, String> {
    db.get()?
        .get_sport_doklady(zam_id, rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sport_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<SportDoklad, String> {
    db.get()?.get_sport_doklad(id).map_err(|e| e.to_string())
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
        .map_err(|e| e.to_string())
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
        .update_sport_doklad(
            id,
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
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_sport_doklad(db: tauri::State<'_, DbState>, id: i32) -> Result<(), String> {
    db.get()?
        .remove_sport_doklad(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sport_roky(db: tauri::State<'_, DbState>) -> Result<Vec<Rok>, String> {
    db.get()?.get_sport_roky().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_yearly_doklady_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_yearly_doklady_report(rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_yearly_sport_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_yearly_sport_report(rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_doklady_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
    mesiac: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_monthly_doklady_report(rok, mesiac)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_sport_report(
    db: tauri::State<'_, DbState>,
    rok: i32,
    mesiac: i32,
) -> Result<Vec<ReportRow>, String> {
    db.get()?
        .get_monthly_sport_report(rok, mesiac)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn export_backup(db: tauri::State<'_, DbState>, dest_path: String) -> Result<(), String> {
    db.get()?
        .export_backup(std::path::Path::new(&dest_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn restore_backup(db: tauri::State<'_, DbState>, source_path: String) -> Result<(), String> {
    db.get()?
        .restore_backup(std::path::Path::new(&source_path))
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            init_logging(app);

            let db_result = open_database(app.handle());
            match &db_result {
                Ok(_) => log::info!("Database initialized"),
                Err(e) => log::error!("Failed to initialize database: {}", e),
            }
            app.manage(DbState(db_result));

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
            get_zamestnanci_report,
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
            get_yearly_doklady_report,
            get_yearly_sport_report,
            get_monthly_doklady_report,
            get_monthly_sport_report,
            export_backup,
            restore_backup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
