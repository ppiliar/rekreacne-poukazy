use super::*;
use rusqlite::params;

fn approx_eq(a: f64, b: f64) -> bool {
    (a - b).abs() < 1e-9
}

fn test_db() -> Database {
    let mut conn = Connection::open_in_memory().expect("open in-memory db");
    Database::configure_connection(&conn).expect("configure connection");
    Database::run_migrations(&mut conn).expect("run migrations");
    Database {
        conn: Mutex::new(conn),
        db_path: None,
    }
}

fn create_temp_test_dir(label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!(
        "rekredb-{label}-{}-{nanos}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn list_files_with_prefix(dir: &Path, prefix: &str) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .unwrap()
        .flatten()
        .map(|e| e.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|name| name.starts_with(prefix) && name.ends_with(".db"))
        })
        .collect()
}

fn insert_raw_doklad(
    db: &Database,
    zam_id: i32,
    rok: i32,
    suma: f64,
    preplatene: Option<f64>,
    datum: Option<&str>,
    schvalene: Option<&str>,
) {
    let conn = db.lock_conn().unwrap();
    conn.execute(
        "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, '', ?, ?)",
        params![suma, preplatene, datum, schvalene, rok, zam_id],
    )
    .unwrap();
}

fn insert_raw_sport_doklad(
    db: &Database,
    zam_id: i32,
    rok: i32,
    suma: f64,
    preplatene: f64,
    datum: Option<&str>,
    schvalene: &str,
) {
    let conn = db.lock_conn().unwrap();
    conn.execute(
        "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, '', ?, ?)",
        params![suma, preplatene, datum, schvalene, rok, zam_id],
    )
    .unwrap();
}

#[test]
fn employee_crud_trimming_duplicates_archive_restore_and_safe_delete() {
    let db = test_db();

    db.add_zamestnanec("  Ján ", " Novák  ").unwrap();
    let list = db.get_zamestnanci().unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].meno, "Ján");
    assert_eq!(list[0].priezvisko, "Novák");
    assert_eq!(list[0].archivovany, 0);
    assert_eq!(list[0].doklady_count, 0);
    let zam_id = list[0].id;

    // Case-insensitive & trimmed duplicate check
    let dup_err = db.add_zamestnanec("ján", "novák").unwrap_err();
    assert!(matches!(dup_err, DbError::AlreadyExists));
    assert_eq!(dup_err.to_string(), "Employee already exists");

    // Empty name validation
    assert!(matches!(
        db.add_zamestnanec("   ", "Test").unwrap_err(),
        DbError::Validation(_)
    ));

    // Add second employee and test edit duplicate prevention + empty delete
    db.add_zamestnanec("Peter", "Hronec").unwrap();
    let second_id = db
        .get_zamestnanci()
        .unwrap()
        .into_iter()
        .find(|z| z.meno == "Peter")
        .unwrap()
        .id;

    assert!(matches!(
        db.edit_zamestnanec(second_id, "JÁN", "NOVÁK").unwrap_err(),
        DbError::AlreadyExists
    ));

    // Deleting an employee with 0 vouchers succeeds
    db.remove_zamestnanec(second_id).unwrap();
    assert!(matches!(
        db.get_zamestnanec(second_id).unwrap_err(),
        DbError::NotFound
    ));

    // Editing own name to same/cased variant succeeds
    db.edit_zamestnanec(zam_id, "Ján", "Novák-Updated").unwrap();
    let fetched = db.get_zamestnanec(zam_id).unwrap();
    assert_eq!(fetched.priezvisko, "Novák-Updated");

    // Edit/archive/restore/remove missing ID returns NotFound
    assert!(matches!(
        db.edit_zamestnanec(9999, "A", "B").unwrap_err(),
        DbError::NotFound
    ));
    assert!(matches!(
        db.archive_zamestnanec(9999).unwrap_err(),
        DbError::NotFound
    ));
    assert!(matches!(
        db.restore_zamestnanec(9999).unwrap_err(),
        DbError::NotFound
    ));
    assert!(matches!(
        db.remove_zamestnanec(9999).unwrap_err(),
        DbError::NotFound
    ));

    // Add vouchers and verify deleting an employee with vouchers is rejected
    db.add_doklad(100.0, "2025-05-01", "Schválené", "", 2025, zam_id)
        .unwrap();
    db.add_sport_doklad(
        200.0,
        "2025-05-02",
        "Schválené",
        "",
        2025,
        zam_id,
        "Dieťa",
        "Test",
        "2015-01-01",
        "Klub",
        "2025-01-01",
        "2025-06-01",
        1,
        1,
    )
    .unwrap();

    let fetched_with_docs = db.get_zamestnanec(zam_id).unwrap();
    assert_eq!(fetched_with_docs.doklady_count, 2);

    assert!(matches!(
        db.remove_zamestnanec(zam_id).unwrap_err(),
        DbError::Validation(_)
    ));
    assert_eq!(db.get_doklady(zam_id, 2025).unwrap().len(), 1);
    assert_eq!(db.get_sport_doklady(zam_id, 2025).unwrap().len(), 1);

    // Archiving preserves vouchers & report totals, blocks new vouchers, and triggers ArchivedExists on duplicate
    db.archive_zamestnanec(zam_id).unwrap();
    assert_eq!(db.get_zamestnanec(zam_id).unwrap().archivovany, 1);

    let doklady_report = db.get_yearly_doklady_report(2025).unwrap();
    assert_eq!(doklady_report.len(), 1);
    assert!(approx_eq(doklady_report[0].total_preplatene, 55.0));

    let sport_report = db.get_yearly_sport_report(2025).unwrap();
    assert_eq!(sport_report.len(), 1);
    assert!(approx_eq(sport_report[0].total_preplatene, 110.0));

    assert!(matches!(
        db.add_doklad(50.0, "-", "Čakajúce", "", 2025, zam_id)
            .unwrap_err(),
        DbError::Validation(_)
    ));
    assert!(matches!(
        db.add_sport_doklad(
            50.0,
            "-",
            "Čakajúce",
            "",
            2025,
            zam_id,
            "Dieťa",
            "Test",
            "2015-01-01",
            "Klub",
            "2025-01-01",
            "2025-06-01",
            1,
            1
        )
        .unwrap_err(),
        DbError::Validation(_)
    ));

    let archived_dup_err = db.add_zamestnanec("ján", "novák-updated").unwrap_err();
    assert!(matches!(archived_dup_err, DbError::ArchivedExists));
    assert_eq!(
        archived_dup_err.to_string(),
        "Employee already exists in archive"
    );

    // Restoring reactivates employee and allows new vouchers
    db.restore_zamestnanec(zam_id).unwrap();
    assert_eq!(db.get_zamestnanec(zam_id).unwrap().archivovany, 0);
    db.add_doklad(100.0, "-", "Čakajúce", "", 2025, zam_id)
        .unwrap();
    assert_eq!(db.get_doklady(zam_id, 2025).unwrap().len(), 2);
}

#[test]
fn doklady_crud_null_datum_exact_cents_and_cap_enforcement() {
    let db = test_db();
    db.add_zamestnanec("Eva", "Testová").unwrap();
    let zam_id = db.get_zamestnanci().unwrap()[0].id;

    // NULL Datum ("-" and "") must round-trip without crashing
    db.add_doklad(2.30, "-", "Schválené", "cent check", 2025, zam_id)
        .unwrap();
    db.add_doklad(200.0, "", "Čakajúce", "pending", 2025, zam_id)
        .unwrap();
    db.add_doklad(300.0, "15.05.2025", "Zamietnuté", "rejected", 2025, zam_id)
        .unwrap();

    let docs = db.get_doklady(zam_id, 2025).unwrap();
    assert_eq!(docs.len(), 3);

    // 2.30 * 0.55 = 1.265 -> 1.27 (exact integer cent half-up)
    let doc1 = docs.iter().find(|d| d.poznamka == "cent check").unwrap();
    assert!(approx_eq(doc1.preplatene, 1.27));
    assert_eq!(doc1.datum, "-");

    // Pending voucher stores estimated preview (200 * 0.55 = 110.0) without consuming approved cap
    let doc2 = docs.iter().find(|d| d.poznamka == "pending").unwrap();
    assert!(approx_eq(doc2.preplatene, 110.0));
    assert_eq!(doc2.datum, "-");

    // Rejected voucher stores 0.0
    let doc3 = docs.iter().find(|d| d.poznamka == "rejected").unwrap();
    assert!(approx_eq(doc3.preplatene, 0.0));
    assert_eq!(doc3.datum, "2025-05-15");

    // Second approved voucher uses remaining cap: 275.00 - 1.27 = 273.73
    db.add_doklad(1000.0, "2025-06-01", "Schválené", "capped", 2025, zam_id)
        .unwrap();
    let docs_after = db.get_doklady(zam_id, 2025).unwrap();
    let capped = docs_after.iter().find(|d| d.poznamka == "capped").unwrap();
    assert!(approx_eq(capped.preplatene, 273.73));

    // Updating doc1 excludes doc1 from used sum (used = 273.73 => remaining = 1.27)
    db.update_doklad(doc1.id, 100.0, "2025-01-10", "Schválené", "updated", 2025)
        .unwrap();
    let updated_doc1 = db.get_doklad(doc1.id).unwrap();
    assert!(approx_eq(updated_doc1.preplatene, 1.27));
    assert_eq!(updated_doc1.datum, "2025-01-10");

    // Years list & remove
    let roky = db.get_roky().unwrap();
    assert_eq!(roky.len(), 1);
    assert_eq!(roky[0].rok, 2025);

    db.remove_doklad(doc3.id).unwrap();
    assert!(matches!(db.get_doklad(doc3.id).unwrap_err(), DbError::NotFound));
    assert!(matches!(db.remove_doklad(doc3.id).unwrap_err(), DbError::NotFound));
    assert!(matches!(
        db.update_doklad(9999, 100.0, "-", "Čakajúce", "", 2025)
            .unwrap_err(),
        DbError::NotFound
    ));
}

#[test]
fn doklady_rejects_invalid_inputs_and_missing_employee() {
    let db = test_db();
    db.add_zamestnanec("Marek", "Valid").unwrap();
    let zam_id = db.get_zamestnanci().unwrap()[0].id;

    assert!(db.add_doklad(f64::NAN, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(f64::INFINITY, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(-10.0, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(0.0, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(100.0, "2025-02-29", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(100.0, "25-02-03", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(100.0, "-", "Neznámy", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(100.0, "-", "Čakajúce", "", 1800, zam_id).is_err());

    // Foreign key constraint rejects non-existent employee
    assert!(db.add_doklad(100.0, "-", "Čakajúce", "", 2025, 9999).is_err());
}

#[test]
fn sport_doklady_crud_normalization_validation_and_cap() {
    let db = test_db();
    db.add_zamestnanec("Lucia", "Športová").unwrap();
    let zam_id = db.get_zamestnanci().unwrap()[0].id;

    // NULL Datum and dot-formatted sport dates are normalized
    db.add_sport_doklad(
        400.0,
        "-",
        "Schválené",
        "first",
        2025,
        zam_id,
        " Adam ",
        " Test ",
        "15.6.2015",
        " FK Klub ",
        "1.1.2025",
        "30.6.2025",
        1,
        1,
    )
    .unwrap();

    // Second pending sport claim gets preview (up to remaining 55.00), does not count against cap
    db.add_sport_doklad(
        200.0,
        "",
        "Čakajúce",
        "pending",
        2025,
        zam_id,
        "Adam",
        "Test",
        "",
        "Klub",
        "",
        "",
        0,
        1,
    )
    .unwrap();

    // Third approved sport claim capped at remaining 55.00 (275 - 220 = 55)
    db.add_sport_doklad(
        300.0,
        "05.09.2025",
        "Schválené",
        "second-approved",
        2025,
        zam_id,
        "Adam",
        "Test",
        "2015-06-15",
        "Klub",
        "2025-07-01",
        "2025-12-31",
        1,
        1,
    )
    .unwrap();

    let docs = db.get_sport_doklady(zam_id, 2025).unwrap();
    assert_eq!(docs.len(), 3);

    let first = docs.iter().find(|d| d.poznamka == "first").unwrap();
    assert!(approx_eq(first.preplatene, 220.0));
    assert_eq!(first.datum, "-");
    assert_eq!(first.dieta_meno, "Adam");
    assert_eq!(first.dieta_datum_narodenia, "2015-06-15");
    assert_eq!(first.obdobie_od, "2025-01-01");
    assert_eq!(first.obdobie_do, "2025-06-30");

    let pending = docs.iter().find(|d| d.poznamka == "pending").unwrap();
    assert!(approx_eq(pending.preplatene, 55.0));
    assert_eq!(pending.datum, "-");

    let second = docs.iter().find(|d| d.poznamka == "second-approved").unwrap();
    assert!(approx_eq(second.preplatene, 55.0));
    assert_eq!(second.datum, "2025-09-05");

    // Period order & flag validation
    assert!(db
        .add_sport_doklad(
            100.0,
            "-",
            "Čakajúce",
            "",
            2025,
            zam_id,
            "",
            "",
            "",
            "",
            "2025-06-01",
            "2025-01-01",
            1,
            1
        )
        .is_err());
    assert!(db
        .add_sport_doklad(100.0, "-", "Čakajúce", "", 2025, zam_id, "", "", "", "", "", "", 2, 1)
        .is_err());

    // Update & remove
    db.update_sport_doklad(
        second.id,
        100.0,
        "2025-09-06",
        "Zamietnuté",
        "rejected-now",
        2025,
        zam_id,
        "Adam",
        "Test",
        "2015-06-15",
        "Klub",
        "2025-07-01",
        "2025-12-31",
        1,
        1,
    )
    .unwrap();
    let fetched = db.get_sport_doklad(second.id).unwrap();
    assert!(approx_eq(fetched.preplatene, 0.0));
    assert_eq!(fetched.datum, "2025-09-06");

    assert_eq!(db.get_sport_roky().unwrap().len(), 1);
    db.remove_sport_doklad(second.id).unwrap();
    assert!(matches!(
        db.remove_sport_doklad(second.id).unwrap_err(),
        DbError::NotFound
    ));
}

#[test]
fn get_zamestnanci_report_includes_all_orders_case_insensitive_and_counts_only_approved() {
    let db = test_db();
    db.add_zamestnanec("Anna", "BezDokladov").unwrap();
    db.add_zamestnanec("a", "smith").unwrap();
    db.add_zamestnanec("B", "Smith").unwrap();
    db.add_zamestnanec("C", "Adams").unwrap();

    let employees = db.get_zamestnanci().unwrap();
    let id_b = employees.iter().find(|e| e.meno == "B").unwrap().id;

    // Approved + null legacy preplatene + pending + wrong year
    insert_raw_doklad(&db, id_b, 2025, 100.0, Some(55.0), Some("2025-01-15"), Some("Schválené"));
    insert_raw_doklad(&db, id_b, 2025, 200.0, None, Some("2025-01-20"), Some("Schválené"));
    insert_raw_doklad(&db, id_b, 2025, 500.0, Some(275.0), Some("2025-02-01"), Some("Čakajúce"));
    insert_raw_doklad(&db, id_b, 2024, 999.0, Some(275.0), Some("2024-01-01"), Some("Schválené"));

    let report = db.get_zamestnanci_report(2025).unwrap();
    let names: Vec<String> = report
        .iter()
        .map(|r| format!("{} {}", r.priezvisko, r.meno))
        .collect();
    assert_eq!(names, vec!["Adams C", "BezDokladov Anna", "smith a", "Smith B"]);

    let row_b = report.iter().find(|r| r.id == id_b).unwrap();
    assert!(approx_eq(row_b.total_suma, 300.0));
    assert!(approx_eq(row_b.total_preplatene, 55.0));
}

#[test]
fn yearly_and_monthly_reports_exclude_pending_rejected_and_match_raw_legacy_dates_strictly() {
    let db = test_db();
    db.add_zamestnanec("Marta", "Mesiacova").unwrap();
    let id = db.get_zamestnanci().unwrap()[0].id;

    // Insert raw un-normalized strings directly into SQLite (no normalize_date_to_iso preprocessing)
    insert_raw_doklad(&db, id, 2025, 100.0, Some(55.0), Some("2025-02-10"), Some("Schválené"));
    insert_raw_doklad(&db, id, 2025, 80.0, Some(44.0), Some("5.2.2025"), Some("Schválené"));
    insert_raw_doklad(&db, id, 2025, 40.0, Some(22.0), Some("15/02/2025"), Some("Schválené"));
    insert_raw_doklad(&db, id, 2025, 20.0, Some(11.0), Some("2025-02-20T09:15:00"), Some("Schválené"));
    // Must be excluded: pending, rejected, wrong month, year mismatch in Datum, garbage dotted string
    insert_raw_doklad(&db, id, 2025, 500.0, Some(275.0), Some("2025-02-12"), Some("Čakajúce"));
    insert_raw_doklad(&db, id, 2025, 500.0, Some(275.0), Some("2025-02-13"), Some("Zamietnuté"));
    insert_raw_doklad(&db, id, 2025, 200.0, Some(110.0), Some("2025-03-01"), Some("Schválené"));
    insert_raw_doklad(&db, id, 2025, 100.0, Some(55.0), Some("2024-02-10"), Some("Schválené"));
    insert_raw_doklad(&db, id, 2025, 100.0, Some(55.0), Some("v1.2.2025"), Some("Schválené"));

    let monthly_dok = db.get_monthly_doklady_report(2025, 2).unwrap();
    assert_eq!(monthly_dok.len(), 1);
    assert!(approx_eq(monthly_dok[0].total_preplatene, 132.0));
    assert_eq!(monthly_dok[0].doklady_count, 4);

    let yearly_dok = db.get_yearly_doklady_report(2025).unwrap();
    assert_eq!(yearly_dok.len(), 1);
    // 4 Feb approved (132) + Mar (110) + 2024-dated Rok=2025 (55) + v1.2.2025 (55) = 352; excludes pending/rejected
    assert!(approx_eq(yearly_dok[0].total_preplatene, 352.0));
    assert_eq!(yearly_dok[0].doklady_count, 7);

    // Same raw-date verification for SportDoklady
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, Some("2025-11-15"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 60.0, 33.0, Some("7.11.2025"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 40.0, 22.0, Some("09/11/2025"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 500.0, 275.0, Some("2025-11-16"), "Čakajúce");
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, Some("2024-11-10"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, Some("x.11.2025"), "Schválené");

    let monthly_sport = db.get_monthly_sport_report(2025, 11).unwrap();
    assert_eq!(monthly_sport.len(), 1);
    assert!(approx_eq(monthly_sport[0].total_preplatene, 110.0));
    assert_eq!(monthly_sport[0].doklady_count, 3);

    let yearly_sport = db.get_yearly_sport_report(2025).unwrap();
    assert_eq!(yearly_sport.len(), 1);
    assert!(approx_eq(yearly_sport[0].total_preplatene, 220.0));
    assert_eq!(yearly_sport[0].doklady_count, 5);
}

#[test]
fn normalize_date_to_iso_handles_valid_and_rejects_invalid_calendar_dates() {
    assert_eq!(
        Database::normalize_date_to_iso("2025-02-03T10:11:12"),
        Some("2025-02-03".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("2025-2-3 08:00:00"),
        Some("2025-02-03".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("03/02/2025"),
        Some("2025-02-03".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("3.2.2025"),
        Some("2025-02-03".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("2024-02-29"),
        Some("2024-02-29".to_string())
    );

    assert_eq!(Database::normalize_date_to_iso(""), None);
    assert_eq!(Database::normalize_date_to_iso("-"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-13-01"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-02-29"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-02-31"), None);
    assert_eq!(Database::normalize_date_to_iso("25-02-03"), None);
    assert_eq!(Database::normalize_date_to_iso("32/01/2025"), None);
    assert_eq!(Database::normalize_date_to_iso("not-a-date"), None);
}

#[test]
fn schema_migrations_version_matches_latest_constant() {
    let mut conn = Connection::open_in_memory().unwrap();
    Database::run_migrations(&mut conn).unwrap();
    let version: i32 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap();
    assert_eq!(version, LATEST_SCHEMA_VERSION);
}

#[test]
fn database_new_creates_pre_migration_backup_on_v1_upgrade_and_skips_when_current_or_new() {
    let unique = format!(
        "rekre-backup-test-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    );
    let temp_dir = std::env::temp_dir().join(unique);
    std::fs::create_dir_all(&temp_dir).unwrap();

    // 1) Brand-new database must NOT create a backups/ directory.
    let fresh_db_path = temp_dir.join("fresh.db");
    {
        let fresh_db = Database::new(fresh_db_path.clone()).unwrap();
        drop(fresh_db);
    }
    assert!(!temp_dir.join("backups").exists());

    // 2) Create a legacy v1 database with NULL Datum and SportDoklad rows.
    let legacy_db_path = temp_dir.join("rekredb.db");
    {
        let conn = Connection::open(&legacy_db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE Zamestnanci (
                Meno TEXT NOT NULL,
                Priezvisko TEXT NOT NULL,
                ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE
            );
            CREATE TABLE Doklady (
                Suma NUMERIC NOT NULL,
                Preplatene NUMERIC,
                Datum DATE,
                Schvalene TEXT,
                Poznamka TEXT,
                Rok INTEGER NOT NULL,
                ZAM_ID INTEGER NOT NULL,
                ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
            );
            CREATE TABLE SportDoklady (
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
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
            );
            PRAGMA user_version = 1;",
        )
        .unwrap();

        conn.execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES ('Ján', 'Starý')",
            [],
        )
        .unwrap();
        let zam_id = conn.last_insert_rowid() as i32;
        conn.execute(
            "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (100.0, 55.0, NULL, 'Schválené', 'legacy', 2025, ?)",
            [zam_id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (80.0, 44.0, NULL, 'Schválené', 'legacy-sport', 2025, ?)",
            [zam_id],
        )
        .unwrap();
    }

    // 3) Opening the v1 DB via Database::new should back up v1 and upgrade to v2.
    {
        let db = Database::new(legacy_db_path.clone()).unwrap();
        let zams = db.get_zamestnanci().unwrap();
        assert_eq!(zams.len(), 1);
        assert_eq!(zams[0].archivovany, 0);
        assert_eq!(zams[0].doklady_count, 2);
        let docs = db.get_doklady(zams[0].id, 2025).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].datum, "-");
        let sport_docs = db.get_sport_doklady(zams[0].id, 2025).unwrap();
        assert_eq!(sport_docs.len(), 1);
        assert_eq!(sport_docs[0].datum, "-");
    }

    let backup_dir = temp_dir.join("backups");
    let pre_migration_files = list_files_with_prefix(&backup_dir, "rekredb-pre-v2-from-v1-");
    assert_eq!(pre_migration_files.len(), 1);
    let daily_files = list_files_with_prefix(&backup_dir, "rekredb-auto-");
    assert_eq!(daily_files.len(), 1);

    // Verify backup is a valid v1 SQLite database containing original data.
    {
        let backup_conn = Connection::open(&pre_migration_files[0]).unwrap();
        let backup_version: i32 = backup_conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(backup_version, 1);
        let emp_count: i64 = backup_conn
            .query_row("SELECT COUNT(*) FROM Zamestnanci", [], |row| row.get(0))
            .unwrap();
        assert_eq!(emp_count, 1);
    }

    // Verify upgraded DB is at v2 with new indexes.
    {
        let upgraded_conn = Connection::open(&legacy_db_path).unwrap();
        let upgraded_version: i32 = upgraded_conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(upgraded_version, LATEST_SCHEMA_VERSION);
        let idx_count: i64 = upgraded_conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name IN ('idx_doklady_zam_rok', 'idx_sport_doklady_zam_rok')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(idx_count, 2);
    }

    // 4) Re-opening the upgraded v2 DB must NOT create another pre-migration or daily backup.
    {
        let db_again = Database::new(legacy_db_path.clone()).unwrap();
        assert_eq!(db_again.get_zamestnanci().unwrap().len(), 1);
    }
    assert_eq!(
        list_files_with_prefix(&backup_dir, "rekredb-pre-v2-from-v1-").len(),
        1
    );
    assert_eq!(list_files_with_prefix(&backup_dir, "rekredb-auto-").len(), 1);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn daily_backup_skips_empty_db_creates_once_per_day_and_prunes_preserving_other_backups() {
    let temp_dir = create_temp_test_dir("daily");
    let db_path = temp_dir.join("rekredb.db");
    let backup_dir = temp_dir.join("backups");

    // 1) Empty DB does not create a daily backup, then populates and closes.
    {
        let db = Database::new(db_path.clone()).unwrap();
        assert!(!backup_dir.exists() || list_files_with_prefix(&backup_dir, "rekredb-auto-").is_empty());
        db.add_zamestnanec("Mária", "Denná").unwrap();
    }

    // 2) Re-opening populated DB creates today's daily backup.
    {
        let _db = Database::new(db_path.clone()).unwrap();
    }
    let daily_files = list_files_with_prefix(&backup_dir, "rekredb-auto-");
    assert_eq!(daily_files.len(), 1);
    {
        let backup_conn = Connection::open(&daily_files[0]).unwrap();
        let count: i64 = backup_conn
            .query_row("SELECT COUNT(*) FROM Zamestnanci", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }

    // 3) Re-opening on the same day does not overwrite/recreate existing daily backup.
    let marker_time = daily_files[0].metadata().unwrap().modified().unwrap();
    {
        let _db = Database::new(db_path.clone()).unwrap();
    }
    assert_eq!(list_files_with_prefix(&backup_dir, "rekredb-auto-").len(), 1);
    assert_eq!(
        daily_files[0].metadata().unwrap().modified().unwrap(),
        marker_time
    );

    // 4) Seeding 5 old daily backups + removing today's + adding unrelated pre-migration backup:
    //    creating today's backup prunes rekredb-auto-* to MAX_DAILY_BACKUPS (5) without deleting pre-migration backup.
    std::fs::remove_file(&daily_files[0]).unwrap();
    for day in 1..=5 {
        let old_daily = backup_dir.join(format!("rekredb-auto-2024-01-0{day}.db"));
        std::fs::write(&old_daily, b"old-daily").unwrap();
    }
    let pre_migration_keep = backup_dir.join("rekredb-pre-v2-from-v1-keep.db");
    std::fs::write(&pre_migration_keep, b"pre-migration").unwrap();

    {
        let _db = Database::new(db_path.clone()).unwrap();
    }

    assert_eq!(
        list_files_with_prefix(&backup_dir, "rekredb-auto-").len(),
        MAX_DAILY_BACKUPS
    );
    assert!(pre_migration_keep.exists());

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn export_backup_creates_standalone_db_overwrites_and_rejects_active_db() {
    let temp_dir = create_temp_test_dir("export");
    let db_path = temp_dir.join("rekredb.db");
    let export_path = temp_dir.join("exports").join("manual.db");

    let db = Database::new(db_path.clone()).unwrap();
    db.add_zamestnanec("Peter", "Export").unwrap();
    let zam_id = db.get_zamestnanci().unwrap()[0].id;
    db.add_doklad(150.0, "2025-05-01", "Schválené", "export", 2025, zam_id)
        .unwrap();

    assert!(db.export_backup(&db_path).is_err());

    db.export_backup(&export_path).unwrap();
    assert!(export_path.exists());

    // Open exported DB independently (using a separate copy dir or read-only check) and verify data
    {
        let exported_conn = Connection::open(&export_path).unwrap();
        let count: i64 = exported_conn
            .query_row("SELECT COUNT(*) FROM Zamestnanci", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }

    // Mutating live DB and exporting to same path overwrites cleanly
    db.add_zamestnanec("Jana", "Druhá").unwrap();
    db.export_backup(&export_path).unwrap();
    {
        let exported_conn = Connection::open(&export_path).unwrap();
        let count: i64 = exported_conn
            .query_row("SELECT COUNT(*) FROM Zamestnanci", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 2);
    }

    drop(db);
    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn restore_backup_validates_creates_pre_restore_backup_and_upgrades_v1() {
    let temp_dir = create_temp_test_dir("restore");
    let db_path = temp_dir.join("rekredb.db");
    let backup_dir = temp_dir.join("backups");

    let db = Database::new(db_path.clone()).unwrap();
    db.add_zamestnanec("Aktuálny", "Používateľ").unwrap();

    // 1) Reject invalid non-SQLite file
    let invalid_file = temp_dir.join("invalid.db");
    std::fs::write(&invalid_file, b"not a sqlite file").unwrap();
    assert!(db.restore_backup(&invalid_file).is_err());
    assert_eq!(db.get_zamestnanci().unwrap()[0].meno, "Aktuálny");

    // 2) Reject valid SQLite DB missing required tables
    let wrong_schema = temp_dir.join("wrong-schema.db");
    {
        let conn = Connection::open(&wrong_schema).unwrap();
        conn.execute_batch("CREATE TABLE Other (id INTEGER PRIMARY KEY);")
            .unwrap();
    }
    assert!(db.restore_backup(&wrong_schema).is_err());
    assert_eq!(db.get_zamestnanci().unwrap()[0].meno, "Aktuálny");

    // 3) Reject restoring from the active DB path itself
    assert!(db.restore_backup(&db_path).is_err());

    // 4) Restore from a valid v1 backup, upgrading schema to LATEST_SCHEMA_VERSION and saving pre-restore backup
    let v1_backup = temp_dir.join("legacy-v1-backup.db");
    {
        let conn = Connection::open(&v1_backup).unwrap();
        conn.execute_batch(
            "PRAGMA user_version = 1;
             CREATE TABLE Zamestnanci (Meno TEXT NOT NULL, Priezvisko TEXT NOT NULL, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE);
             CREATE TABLE Doklady (Suma NUMERIC NOT NULL, Preplatene NUMERIC, Datum DATE, Schvalene TEXT, Poznamka TEXT, Rok INTEGER NOT NULL, ZAM_ID INTEGER NOT NULL, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE);
             CREATE TABLE SportDoklady (Suma NUMERIC NOT NULL, Preplatene NUMERIC NOT NULL, Datum DATE, Schvalene TEXT NOT NULL DEFAULT 'Čakajúce', Poznamka TEXT NOT NULL DEFAULT '', Rok INTEGER NOT NULL, ZAM_ID INTEGER NOT NULL, DietaMeno TEXT NOT NULL DEFAULT '', DietaPriezvisko TEXT NOT NULL DEFAULT '', DietaDatumNarodenia TEXT NOT NULL DEFAULT '', OrganizaciaNazov TEXT NOT NULL DEFAULT '', ObdobieOd TEXT NOT NULL DEFAULT '', ObdobieDo TEXT NOT NULL DEFAULT '', Clenstvo6M INTEGER NOT NULL DEFAULT 0, TrvalyPobytSR INTEGER NOT NULL DEFAULT 1, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE);
             INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES ('Obnovený', 'Zamestnanec');",
        )
        .unwrap();
    }

    db.restore_backup(&v1_backup).unwrap();

    let zams = db.get_zamestnanci().unwrap();
    assert_eq!(zams.len(), 1);
    assert_eq!(zams[0].meno, "Obnovený");

    let pre_restore_files = list_files_with_prefix(&backup_dir, "rekredb-pre-restore-");
    assert_eq!(pre_restore_files.len(), 1);
    {
        let safety_conn = Connection::open(&pre_restore_files[0]).unwrap();
        let saved_name: String = safety_conn
            .query_row("SELECT Meno FROM Zamestnanci LIMIT 1", [], |row| row.get(0))
            .unwrap();
        assert_eq!(saved_name, "Aktuálny");
    }

    drop(db);
    let upgraded_conn = Connection::open(&db_path).unwrap();
    let version: i32 = upgraded_conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap();
    assert_eq!(version, LATEST_SCHEMA_VERSION);

    let _ = std::fs::remove_dir_all(&temp_dir);
}
