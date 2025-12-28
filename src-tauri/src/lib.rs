mod db;

use db::{Database, Doklad, Rok, Zamestnanec, ZamestnanecReportRow, ReportRow};
use db::SportDoklad;
use std::sync::OnceLock;

#[cfg(not(feature = "portable"))]
use tauri::Manager;

static DB: OnceLock<Database> = OnceLock::new();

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
        return Ok(exe_dir.join("rekredb.db"));
    }

    #[cfg(not(feature = "portable"))]
    {
        let data_dir = app_handle
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?;
        return Ok(data_dir.join("rekredb.db"));
    }
}

#[tauri::command]
fn init_db(app_handle: tauri::AppHandle) -> Result<(), String> {
    let db_path = resolve_db_path(&app_handle)?;

    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let db = Database::new(db_path.clone()).map_err(|e| {
        #[cfg(feature = "portable")]
        {
            return format!(
                "Portable build cannot create/open database at {}. Move the app to a writable folder (e.g. Desktop). Original error: {}",
                db_path.display(),
                e
            );
        }

        #[cfg(not(feature = "portable"))]
        {
            return e.to_string();
        }
    })?;
    DB.get_or_init(|| db);

    Ok(())
}

#[tauri::command]
fn add_zamestnanec(meno: String, priezvisko: String) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .add_zamestnanec(&meno, &priezvisko)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn edit_zamestnanec(id: i32, meno: String, priezvisko: String) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .edit_zamestnanec(id, &meno, &priezvisko)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_zamestnanec(id: i32) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .remove_zamestnanec(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanec(id: i32) -> Result<Zamestnanec, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_zamestnanec(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanci() -> Result<Vec<Zamestnanec>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_zamestnanci()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_zamestnanci_report(rok: i32) -> Result<Vec<ZamestnanecReportRow>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_zamestnanci_report(rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn add_doklad(
    suma: f64,
    preplatene: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
    zam_id: i32,
) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .add_doklad(suma, preplatene, &datum, &schvalene, &poznamka, rok, zam_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_doklad(
    id: i32,
    suma: f64,
    preplatene: f64,
    datum: String,
    schvalene: String,
    poznamka: String,
    rok: i32,
) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .update_doklad(id, suma, preplatene, &datum, &schvalene, &poznamka, rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_doklad(id: i32) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .remove_doklad(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_doklad(id: i32) -> Result<Doklad, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_doklad(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_doklady(zam_id: i32, rok: i32) -> Result<Vec<Doklad>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_doklady(zam_id, rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_roky() -> Result<Vec<Rok>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_roky()
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                if let Err(e) = init_db(app_handle) {
                    eprintln!("Failed to initialize database: {}", e);
                }
            });

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            init_db,
            add_zamestnanec,
            edit_zamestnanec,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
fn get_sport_doklady(zam_id: i32, rok: i32) -> Result<Vec<SportDoklad>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_sport_doklady(zam_id, rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sport_doklad(id: i32) -> Result<SportDoklad, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_sport_doklad(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn add_sport_doklad(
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
    DB.get()
        .ok_or("Database not initialized")?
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

#[tauri::command]
fn update_sport_doklad(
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
    DB.get()
        .ok_or("Database not initialized")?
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
fn remove_sport_doklad(id: i32) -> Result<(), String> {
    DB.get()
        .ok_or("Database not initialized")?
        .remove_sport_doklad(id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sport_roky() -> Result<Vec<Rok>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_sport_roky()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_yearly_doklady_report(rok: i32) -> Result<Vec<ReportRow>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_yearly_doklady_report(rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_yearly_sport_report(rok: i32) -> Result<Vec<ReportRow>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_yearly_sport_report(rok)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_doklady_report(rok: i32, mesiac: i32) -> Result<Vec<ReportRow>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_monthly_doklady_report(rok, mesiac)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_sport_report(rok: i32, mesiac: i32) -> Result<Vec<ReportRow>, String> {
    DB.get()
        .ok_or("Database not initialized")?
        .get_monthly_sport_report(rok, mesiac)
        .map_err(|e| e.to_string())
}
