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
        _lock_file: None,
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
fn employee_crud_trimming_duplicates_archive_readonly_and_safe_delete() {
    let db = test_db();

    db.add_zamestnanec("  Ján ", " Novák  ", None).unwrap();
    let list = db.get_zamestnanci(Some(2025)).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].meno, "Ján");
    assert_eq!(list[0].priezvisko, "Novák");
    assert_eq!(list[0].archivovany, 0);
    assert_eq!(list[0].doklady_count, 0);
    assert!(approx_eq(list[0].rekre_preplatene_rok, 0.0));
    assert!(approx_eq(list[0].sport_preplatene_rok, 0.0));
    assert_eq!(list[0].cakajuce_count, 0);
    let zam_id = list[0].id;

    // Case-insensitive & trimmed duplicate check
    let dup_err = db.add_zamestnanec("ján", "novák", None).unwrap_err();
    assert!(matches!(dup_err, DbError::AlreadyExists));
    assert_eq!(
        dup_err.to_string(),
        "Zamestnanec s týmto menom a priezviskom už existuje."
    );

    // Empty name validation
    assert!(matches!(
        db.add_zamestnanec("   ", "Test", None).unwrap_err(),
        DbError::Validation(_)
    ));

    // Add second employee and test edit duplicate prevention + empty delete
    db.add_zamestnanec("Peter", "Hronec", None).unwrap();
    let second_id = db
        .get_zamestnanci(None)
        .unwrap()
        .into_iter()
        .find(|z| z.meno == "Peter")
        .unwrap()
        .id;

    assert!(matches!(
        db.edit_zamestnanec(second_id, "JÁN", "NOVÁK", None).unwrap_err(),
        DbError::AlreadyExists
    ));

    // Deleting an employee with 0 vouchers succeeds
    db.remove_zamestnanec(second_id).unwrap();
    assert!(matches!(
        db.get_zamestnanec(second_id).unwrap_err(),
        DbError::NotFound
    ));

    // Editing own name succeeds
    db.edit_zamestnanec(zam_id, "Ján", "Novák-Updated", None).unwrap();
    let fetched = db.get_zamestnanec(zam_id).unwrap();
    assert_eq!(fetched.priezvisko, "Novák-Updated");

    // Edit/archive/restore/remove missing ID returns NotFound
    assert!(matches!(
        db.edit_zamestnanec(9999, "A", "B", None).unwrap_err(),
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
    db.add_doklad(100.0, "2025-05-01", "Schválené", " pozn ", 2025, zam_id)
        .unwrap();
    db.add_sport_doklad(
        200.0,
        "2025-05-02",
        "Schválené",
        " sport ",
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

    let doklad_id = db.get_doklady(zam_id, 2025).unwrap()[0].id;
    let sport_id = db.get_sport_doklady(zam_id, 2025).unwrap()[0].id;
    assert_eq!(db.get_doklad(doklad_id).unwrap().poznamka, "pozn");
    assert_eq!(db.get_sport_doklad(sport_id).unwrap().poznamka, "sport");

    let fetched_with_docs = db.get_zamestnanec(zam_id).unwrap();
    assert_eq!(fetched_with_docs.doklady_count, 2);

    assert!(matches!(
        db.remove_zamestnanec(zam_id).unwrap_err(),
        DbError::Validation(_)
    ));

    // Archiving preserves vouchers & report totals, and makes ALL voucher writes read-only
    db.archive_zamestnanec(zam_id).unwrap();
    assert_eq!(db.get_zamestnanec(zam_id).unwrap().archivovany, 1);

    let doklady_report = db.get_yearly_doklady_report(2025).unwrap();
    assert_eq!(doklady_report.len(), 1);
    assert!(approx_eq(doklady_report[0].total_preplatene, 55.0));

    let sport_report = db.get_yearly_sport_report(2025).unwrap();
    assert_eq!(sport_report.len(), 1);
    assert!(approx_eq(sport_report[0].total_preplatene, 110.0));

    let expected_archived_msg =
        "Nie je možné upravovať doklady archivovaného zamestnanca. Najprv ho obnovte.";
    assert_eq!(
        db.add_doklad(50.0, "-", "Čakajúce", "", 2025, zam_id)
            .unwrap_err()
            .to_string(),
        expected_archived_msg
    );
    assert_eq!(
        db.update_doklad(doklad_id, 120.0, "2025-05-01", "Schválené", "", 2025)
            .unwrap_err()
            .to_string(),
        expected_archived_msg
    );
    assert_eq!(
        db.remove_doklad(doklad_id).unwrap_err().to_string(),
        expected_archived_msg
    );
    assert_eq!(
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
        .unwrap_err()
        .to_string(),
        expected_archived_msg
    );
    assert_eq!(
        db.update_sport_doklad(
            sport_id,
            150.0,
            "2025-05-02",
            "Schválené",
            "",
            2025,
            "Dieťa",
            "Test",
            "2015-01-01",
            "Klub",
            "2025-01-01",
            "2025-06-01",
            1,
            1
        )
        .unwrap_err()
        .to_string(),
        expected_archived_msg
    );
    assert_eq!(
        db.remove_sport_doklad(sport_id).unwrap_err().to_string(),
        expected_archived_msg
    );
    assert_eq!(
        db.recalculate_year_vouchers("doklady", zam_id, 2025)
            .unwrap_err()
            .to_string(),
        expected_archived_msg
    );

    let archived_dup_err = db.add_zamestnanec("ján", "novák-updated", None).unwrap_err();
    assert!(matches!(archived_dup_err, DbError::ArchivedExists));
    assert_eq!(
        archived_dup_err.to_string(),
        "Zamestnanec s týmto menom a priezviskom už existuje v archíve."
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
    db.add_zamestnanec("Eva", "Testová", None).unwrap();
    let zam_id = db.get_zamestnanci(None).unwrap()[0].id;

    // Approved voucher requires valid date matching rok
    assert_eq!(
        db.add_doklad(2.30, "-", "Schválené", "missing-date", 2025, zam_id)
            .unwrap_err()
            .to_string(),
        "Pri schválenom doklade je povinné vyplniť dátum."
    );
    assert_eq!(
        db.add_doklad(2.30, "2024-05-01", "Schválené", "wrong-year", 2025, zam_id)
            .unwrap_err()
            .to_string(),
        "Rok dátumu sa musí zhodovať s vybraným rokom dokladu."
    );

    // Valid approved with Slovak spaced date, plus pending/rejected with NULL datum
    db.add_doklad(2.30, "5. 2. 2025", "Schválené", "cent check", 2025, zam_id)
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
    assert_eq!(doc1.datum, "2025-02-05");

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
    assert!(matches!(
        db.get_doklad(doc3.id).unwrap_err(),
        DbError::NotFound
    ));
    assert!(matches!(
        db.remove_doklad(doc3.id).unwrap_err(),
        DbError::NotFound
    ));
    assert!(matches!(
        db.update_doklad(9999, 100.0, "-", "Čakajúce", "", 2025)
            .unwrap_err(),
        DbError::NotFound
    ));
}

#[test]
fn doklady_rejects_invalid_inputs_and_missing_employee() {
    let db = test_db();
    db.add_zamestnanec("Marek", "Valid", None).unwrap();
    let zam_id = db.get_zamestnanci(None).unwrap()[0].id;

    assert!(db.add_doklad(f64::NAN, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db
        .add_doklad(f64::INFINITY, "-", "Čakajúce", "", 2025, zam_id)
        .is_err());
    assert!(db.add_doklad(-10.0, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(0.0, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db.add_doklad(0.004, "-", "Čakajúce", "", 2025, zam_id).is_err());
    assert!(db
        .add_doklad(1_000_000_001.0, "-", "Čakajúce", "", 2025, zam_id)
        .is_err());
    assert!(db
        .add_doklad(100.0, "2025-02-29", "Čakajúce", "", 2025, zam_id)
        .is_err());
    assert!(db
        .add_doklad(100.0, "25-02-03", "Čakajúce", "", 2025, zam_id)
        .is_err());
    assert!(db
        .add_doklad(100.0, "-", "Neznámy", "", 2025, zam_id)
        .is_err());
    assert!(db
        .add_doklad(100.0, "-", "Čakajúce", "", 1800, zam_id)
        .is_err());

    // Foreign key / missing employee check rejects non-existent employee
    assert!(matches!(
        db.add_doklad(100.0, "-", "Čakajúce", "", 2025, 9999)
            .unwrap_err(),
        DbError::NotFound
    ));
}

#[test]
fn sport_doklady_crud_normalization_validation_and_cap() {
    let db = test_db();
    db.add_zamestnanec("Lucia", "Športová", None).unwrap();
    let zam_id = db.get_zamestnanci(None).unwrap()[0].id;

    // Approved sport voucher requires valid date in matching year
    assert!(db
        .add_sport_doklad(
            400.0,
            "-",
            "Schválené",
            "no-date",
            2025,
            zam_id,
            "Adam",
            "Test",
            "15.6.2015",
            "FK Klub",
            "1.1.2025",
            "30.6.2025",
            1,
            1,
        )
        .is_err());
    assert!(db
        .add_sport_doklad(
            400.0,
            "2024-06-01",
            "Schválené",
            "wrong-year",
            2025,
            zam_id,
            "Adam",
            "Test",
            "15.6.2015",
            "FK Klub",
            "1.1.2025",
            "30.6.2025",
            1,
            1,
        )
        .is_err());

    // Spaced Slovak dates and dot-formatted sport dates are normalized
    db.add_sport_doklad(
        400.0,
        "15. 03. 2025",
        "Schválené",
        "first",
        2025,
        zam_id,
        " Adam ",
        " Test ",
        "15. 6. 2015",
        " FK Klub ",
        "1.1.2025",
        "30.6.2025",
        1,
        1,
    )
    .unwrap();

    // Pending sport claim can have empty Datum and gets preview (up to remaining 55.00)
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
    assert_eq!(first.datum, "2025-03-15");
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
            "",
            "",
            2,
            1
        )
        .is_err());

    // Update (without zam_id param) & remove
    db.update_sport_doklad(
        second.id,
        100.0,
        "2025-09-06",
        "Zamietnuté",
        "rejected-now",
        2025,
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
    assert_eq!(fetched.zam_id, zam_id);

    assert_eq!(db.get_sport_roky().unwrap().len(), 1);
    db.remove_sport_doklad(second.id).unwrap();
    assert!(matches!(
        db.remove_sport_doklad(second.id).unwrap_err(),
        DbError::NotFound
    ));
}

#[test]
fn recalculate_year_preview_and_apply_updates_capped_approved_and_pending() {
    let db = test_db();
    db.add_zamestnanec("Katarína", "Prepočtová", None).unwrap();
    let zam_id = db.get_zamestnanci(None).unwrap()[0].id;

    // Voucher 1: 400 -> 220 (approved)
    db.add_doklad(400.0, "2025-02-01", "Schválené", "v1", 2025, zam_id)
        .unwrap();
    // Voucher 2: 300 -> 55 capped (approved; full 55% would be 165)
    db.add_doklad(300.0, "2025-03-01", "Schválené", "v2", 2025, zam_id)
        .unwrap();
    // Voucher 3: 100 -> 0 preview (pending; cap already reached)
    db.add_doklad(100.0, "", "Čakajúce", "v3", 2025, zam_id)
        .unwrap();

    let docs = db.get_doklady(zam_id, 2025).unwrap();
    let v1 = docs.iter().find(|d| d.poznamka == "v1").unwrap();
    let v2 = docs.iter().find(|d| d.poznamka == "v2").unwrap();
    let v3 = docs.iter().find(|d| d.poznamka == "v3").unwrap();
    assert!(approx_eq(v1.preplatene, 220.0));
    assert!(approx_eq(v2.preplatene, 55.0));
    assert!(approx_eq(v3.preplatene, 0.0));

    // Delete v1 -> v2 is now stale/under-reimbursed at 55.0 instead of 165.0
    db.remove_doklad(v1.id).unwrap();

    let preview = db.preview_recalculate_year("doklady", zam_id, 2025).unwrap();
    assert_eq!(preview.affected_count, 1);
    assert!(approx_eq(preview.current_total, 55.0));
    assert!(approx_eq(preview.recalculated_total, 165.0));

    // Preview does not mutate DB
    assert!(approx_eq(db.get_doklad(v2.id).unwrap().preplatene, 55.0));

    // Apply recalculation -> updates both v2 (approved -> 165.0) and v3 (pending -> 55.0)
    let updated = db
        .recalculate_year_vouchers("doklady", zam_id, 2025)
        .unwrap();
    assert_eq!(updated, 2);
    assert!(approx_eq(db.get_doklad(v2.id).unwrap().preplatene, 165.0));
    assert!(approx_eq(db.get_doklad(v3.id).unwrap().preplatene, 55.0));

    // Subsequent preview shows 0 affected
    let preview_after = db.preview_recalculate_year("doklady", zam_id, 2025).unwrap();
    assert_eq!(preview_after.affected_count, 0);
    assert!(approx_eq(preview_after.current_total, 165.0));
    assert!(approx_eq(preview_after.recalculated_total, 165.0));

    // Sport recalculation works identically
    db.add_sport_doklad(
        500.0,
        "2025-01-10",
        "Schválené",
        "s1",
        2025,
        zam_id,
        "A",
        "B",
        "",
        "Klub",
        "",
        "",
        1,
        1,
    )
    .unwrap();
    db.add_sport_doklad(
        200.0,
        "2025-04-10",
        "Schválené",
        "s2",
        2025,
        zam_id,
        "A",
        "B",
        "",
        "Klub",
        "",
        "",
        1,
        1,
    )
    .unwrap();
    let sdocs = db.get_sport_doklady(zam_id, 2025).unwrap();
    let s1 = sdocs.iter().find(|d| d.poznamka == "s1").unwrap();
    let s2 = sdocs.iter().find(|d| d.poznamka == "s2").unwrap();
    assert!(approx_eq(s2.preplatene, 0.0));
    db.remove_sport_doklad(s1.id).unwrap();

    let sp_preview = db.preview_recalculate_year("sport", zam_id, 2025).unwrap();
    assert_eq!(sp_preview.affected_count, 1);
    assert!(approx_eq(sp_preview.recalculated_total, 110.0));
    assert_eq!(
        db.recalculate_year_vouchers("sport", zam_id, 2025).unwrap(),
        1
    );
    assert!(approx_eq(db.get_sport_doklad(s2.id).unwrap().preplatene, 110.0));
}

#[test]
fn reports_use_integer_cents_slovak_collation_strict_dates_and_excluded_count() {
    let db = test_db();
    for (meno, priezvisko) in [
        ("Zuzana", "Žiaková"),
        ("Marek", "Zeman"),
        ("Ivan", "Štefan"),
        ("Elena", "Čierna"),
        ("Adam", "Cibula"),
        ("Peter", "Ábel"),
        ("Boris", "Adams"),
    ] {
        db.add_zamestnanec(meno, priezvisko, None).unwrap();
    }

    let employees = db.get_zamestnanci(Some(2025)).unwrap();
    let id_of = |priezvisko: &str| {
        employees
            .iter()
            .find(|e| e.priezvisko == priezvisko)
            .unwrap()
            .id
    };

    for priezvisko in [
        "Žiaková", "Zeman", "Štefan", "Čierna", "Cibula", "Ábel", "Adams",
    ] {
        insert_raw_doklad(
            &db,
            id_of(priezvisko),
            2025,
            100.0,
            Some(55.0),
            Some("2025-04-10"),
            Some("Schválené"),
        );
    }

    // Verify Slovak diacritic collation order (Á after A, Č after C, Š before Z, Ž after Z)
    let yearly = db.get_yearly_doklady_report(2025).unwrap();
    let sorted_surnames: Vec<&str> = yearly.iter().map(|r| r.priezvisko.as_str()).collect();
    assert_eq!(
        sorted_surnames,
        vec![
            "Adams",
            "Ábel",
            "Cibula",
            "Čierna",
            "Štefan",
            "Zeman",
            "Žiaková"
        ]
    );

    // Float drift check (0.10 + 0.20 == 0.30 exact in cents) & legacy date edge cases
    let id = id_of("Adams");
    insert_raw_doklad(&db, id, 2025, 1.0, Some(0.10), Some("2025-2-3"), Some("Schválené"));
    insert_raw_doklad(
        &db,
        id,
        2025,
        1.0,
        Some(0.20),
        Some("5. 2. 2025"),
        Some("Schválené"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        40.0,
        Some(22.0),
        Some("15/02/2025"),
        Some("Schválené"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        20.0,
        Some(11.0),
        Some("2025-02-20T09:15:00"),
        Some("Schválené"),
    );
    // Must be excluded from Feb 2025 monthly report:
    insert_raw_doklad(
        &db,
        id,
        2025,
        500.0,
        Some(275.0),
        Some("2025-02-12"),
        Some("Čakajúce"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        500.0,
        Some(275.0),
        Some("2025-02-13"),
        Some("Zamietnuté"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        100.0,
        Some(55.0),
        Some("31.02.2025"),
        Some("Schválené"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        100.0,
        Some(55.0),
        Some("1.2.3.2025"),
        Some("Schválené"),
    );
    insert_raw_doklad(
        &db,
        id,
        2025,
        100.0,
        Some(55.0),
        Some("2024-02-10"),
        Some("Schválené"),
    );
    insert_raw_doklad(&db, id, 2025, 100.0, Some(55.0), None, Some("Schválené"));

    let monthly_dok = db.get_monthly_doklady_report(2025, 2).unwrap();
    assert_eq!(monthly_dok.len(), 1);
    // 0.10 + 0.20 + 22.0 + 11.0 = 33.30 exactly
    assert_eq!(monthly_dok[0].total_preplatene, 33.30);
    assert_eq!(monthly_dok[0].doklady_count, 4);

    // Excluded count: 31.02.2025 (invalid), 1.2.3.2025 (invalid), 2024-02-10 (wrong year), NULL = 4
    assert_eq!(
        db.get_monthly_report_excluded_count("doklady", 2025)
            .unwrap(),
        4
    );

    // Same raw-date & excluded count verification for SportDoklady
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, Some("2025-11-15"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 60.0, 33.0, Some("7. 11. 2025"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 40.0, 22.0, Some("09/11/2025"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 500.0, 275.0, Some("2025-11-16"), "Čakajúce");
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, Some("2024-11-10"), "Schválené");
    insert_raw_sport_doklad(&db, id, 2025, 100.0, 55.0, None, "Schválené");

    let monthly_sport = db.get_monthly_sport_report(2025, 11).unwrap();
    assert_eq!(monthly_sport.len(), 1);
    assert_eq!(monthly_sport[0].total_preplatene, 110.0);
    assert_eq!(monthly_sport[0].doklady_count, 3);
    assert_eq!(
        db.get_monthly_report_excluded_count("sport", 2025).unwrap(),
        2
    );
}

#[test]
fn zamestnanci_summary_fields_and_sport_child_profiles() {
    let db = test_db();
    db.add_zamestnanec("Mária", "Profilová", None).unwrap();
    let zam_id = db.get_zamestnanci(Some(2025)).unwrap()[0].id;

    db.add_doklad(100.0, "2025-05-01", "Schválené", "", 2025, zam_id)
        .unwrap();
    db.add_doklad(100.0, "", "Čakajúce", "", 2025, zam_id)
        .unwrap();
    db.add_doklad(100.0, "2024-05-01", "Schválené", "", 2024, zam_id)
        .unwrap();
    // Prior-year pending voucher must count toward all-time DokladyCount and 2024 CakajuceCount,
    // but NOT toward 2025 DokladyCountRok or 2025 CakajuceCount.
    db.add_doklad(80.0, "", "Čakajúce", "", 2024, zam_id)
        .unwrap();

    // Older profile for child Adam (clenstvo 0)
    db.add_sport_doklad(
        100.0,
        "2025-01-15",
        "Schválené",
        "",
        2025,
        zam_id,
        "Adam",
        "Profilový",
        "2014-03-10",
        "FK Starý",
        "2025-01-01",
        "2025-06-30",
        0,
        1,
    )
    .unwrap();
    // Blank child/org row (must be skipped in profiles)
    db.add_sport_doklad(
        50.0,
        "",
        "Čakajúce",
        "",
        2025,
        zam_id,
        "",
        "",
        "",
        "",
        "",
        "",
        0,
        1,
    )
    .unwrap();
    // Newer duplicate for Adam (case-variant, clenstvo 1 -> newer wins)
    db.add_sport_doklad(
        200.0,
        "2025-06-15",
        "Schválené",
        "",
        2025,
        zam_id,
        "adam",
        "profilový",
        "2014-03-10",
        "fk starý",
        "2025-07-01",
        "2025-12-31",
        1,
        1,
    )
    .unwrap();
    // Distinct second child
    db.add_sport_doklad(
        100.0,
        "",
        "Čakajúce",
        "",
        2025,
        zam_id,
        "Ema",
        "Profilová",
        "2017-08-20",
        "Tenis Klub",
        "",
        "",
        1,
        1,
    )
    .unwrap();

    let summary_2025 = &db.get_zamestnanci(Some(2025)).unwrap()[0];
    assert_eq!(summary_2025.doklady_count, 8);
    assert_eq!(summary_2025.doklady_count_rok, 6);
    assert!(approx_eq(summary_2025.rekre_preplatene_rok, 55.0));
    assert!(approx_eq(summary_2025.sport_preplatene_rok, 165.0));
    assert_eq!(summary_2025.cakajuce_count, 3);

    let summary_2024 = &db.get_zamestnanci(Some(2024)).unwrap()[0];
    assert_eq!(summary_2024.doklady_count, 8);
    assert_eq!(summary_2024.doklady_count_rok, 2);
    assert!(approx_eq(summary_2024.rekre_preplatene_rok, 55.0));
    assert!(approx_eq(summary_2024.sport_preplatene_rok, 0.0));
    assert_eq!(summary_2024.cakajuce_count, 1);

    let summary_2026 = &db.get_zamestnanci(Some(2026)).unwrap()[0];
    assert_eq!(summary_2026.doklady_count, 8);
    assert_eq!(summary_2026.doklady_count_rok, 0);
    assert_eq!(summary_2026.cakajuce_count, 0);

    let profiles = db.get_sport_child_profiles(zam_id).unwrap();
    assert_eq!(profiles.len(), 2);
    // Most recent first: Ema, then newer Adam (with clenstvo_6m = 1)
    assert_eq!(profiles[0].dieta_meno, "Ema");
    assert_eq!(profiles[0].organizacia_nazov, "Tenis Klub");
    assert_eq!(profiles[1].dieta_meno, "adam");
    assert_eq!(profiles[1].clenstvo_6m, 1);
}

#[test]
fn normalize_date_to_iso_handles_valid_slovak_spaced_and_rejects_invalid_dates() {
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
        Database::normalize_date_to_iso("15. 03. 2025"),
        Some("2025-03-15".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("5. 2. 2025"),
        Some("2025-02-05".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("5. 2. 2025 14:30:00"),
        Some("2025-02-05".to_string())
    );
    assert_eq!(
        Database::normalize_date_to_iso("2024-02-29"),
        Some("2024-02-29".to_string())
    );

    assert_eq!(Database::normalize_date_to_iso(""), None);
    assert_eq!(Database::normalize_date_to_iso("-"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-13-01"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-02-29"), None);
    assert_eq!(Database::normalize_date_to_iso("31.02.2025"), None);
    assert_eq!(Database::normalize_date_to_iso("1.2.3.2025"), None);
    assert_eq!(Database::normalize_date_to_iso("15/02.2025"), None);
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
fn database_new_rejects_future_schema_version_and_concurrent_lockfile() {
    let temp_dir = create_temp_test_dir("future-and-lock");

    // 1) Future schema version is rejected cleanly
    let future_db_path = temp_dir.join("future.db");
    {
        let conn = Connection::open(&future_db_path).unwrap();
        conn.execute_batch(&format!("PRAGMA user_version = {};", LATEST_SCHEMA_VERSION + 1))
            .unwrap();
    }
    let err = Database::new(future_db_path).err().unwrap();
    assert!(matches!(err, DbError::Migration(_)));
    assert!(err.to_string().contains("novšou verziou"));

    // 2) Second Database::new on same path fails with AlreadyRunning
    let active_db_path = temp_dir.join("active.db");
    let first = Database::new(active_db_path.clone()).unwrap();
    let lock_err = Database::new(active_db_path.clone()).err().unwrap();
    assert!(matches!(lock_err, DbError::AlreadyRunning));
    assert_eq!(
        lock_err.to_string(),
        "Aplikácia je už spustená pre túto databázu."
    );
    drop(first);

    // Re-opening after drop succeeds
    let reopened = Database::new(active_db_path).unwrap();
    drop(reopened);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn database_new_upgrades_v1_cascade_to_v3_restrict_with_pre_migration_backup() {
    let temp_dir = create_temp_test_dir("v1-to-v3");

    // 1) Brand-new database must NOT create a backups/ directory.
    let fresh_db_path = temp_dir.join("fresh.db");
    {
        let fresh_db = Database::new(fresh_db_path.clone()).unwrap();
        drop(fresh_db);
    }
    assert!(!temp_dir.join("backups").exists());

    // 2) Create a legacy v1 database with ON DELETE CASCADE and NULL Datum rows.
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

    // 3) Opening the v1 DB via Database::new should back up v1 and upgrade to v3.
    {
        let db = Database::new(legacy_db_path.clone()).unwrap();
        let zams = db.get_zamestnanci(Some(2025)).unwrap();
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
    let pre_migration_files = list_files_with_prefix(
        &backup_dir,
        &format!("rekredb-pre-v{LATEST_SCHEMA_VERSION}-from-v1-"),
    );
    assert_eq!(pre_migration_files.len(), 1);
    let daily_files = list_files_with_prefix(&backup_dir, "rekredb-auto-");
    assert_eq!(daily_files.len(), 1);

    // Verify upgraded DB is at v3 with ON DELETE RESTRICT (no ON DELETE CASCADE) and all indexes.
    {
        let upgraded_conn = Connection::open(&legacy_db_path).unwrap();
        let upgraded_version: i32 = upgraded_conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(upgraded_version, LATEST_SCHEMA_VERSION);

        for table in ["Doklady", "SportDoklady"] {
            let ddl: String = upgraded_conn
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            assert!(ddl.contains("ON DELETE RESTRICT"), "{table} DDL: {ddl}");
            assert!(!ddl.contains("ON DELETE CASCADE"), "{table} DDL: {ddl}");
        }

        let idx_count: i64 = upgraded_conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name IN ('idx_doklady_zam_rok', 'idx_doklady_rok', 'idx_sport_doklady_zam_rok', 'idx_sport_doklady_rok')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(idx_count, 4);
    }

    // 4) Re-opening the upgraded v3 DB must NOT create another pre-migration or daily backup.
    {
        let db_again = Database::new(legacy_db_path.clone()).unwrap();
        assert_eq!(db_again.get_zamestnanci(None).unwrap().len(), 1);
    }
    assert_eq!(
        list_files_with_prefix(
            &backup_dir,
            &format!("rekredb-pre-v{LATEST_SCHEMA_VERSION}-from-v1-")
        )
        .len(),
        1
    );
    assert_eq!(list_files_with_prefix(&backup_dir, "rekredb-auto-").len(), 1);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn daily_backup_skips_empty_db_creates_once_per_day_and_prunes_by_filename() {
    let temp_dir = create_temp_test_dir("daily");
    let db_path = temp_dir.join("rekredb.db");
    let backup_dir = temp_dir.join("backups");

    // 1) Empty DB does not create a daily backup, then populates and closes.
    {
        let db = Database::new(db_path.clone()).unwrap();
        assert!(
            !backup_dir.exists() || list_files_with_prefix(&backup_dir, "rekredb-auto-").is_empty()
        );
        db.add_zamestnanec("Mária", "Denná", None).unwrap();
    }

    // 2) Re-opening populated DB creates today's daily backup.
    {
        let _db = Database::new(db_path.clone()).unwrap();
    }
    let daily_files = list_files_with_prefix(&backup_dir, "rekredb-auto-");
    assert_eq!(daily_files.len(), 1);

    // 3) Seeding 5 old daily backups (2024-01-01..05) + removing today's + unrelated pre-migration backup:
    //    creating today's backup keeps the 5 newest filenames (drops 2024-01-01) and preserves pre-migration backup.
    std::fs::remove_file(&daily_files[0]).unwrap();
    for day in 1..=5 {
        let old_daily = backup_dir.join(format!("rekredb-auto-2024-01-0{day}.db"));
        std::fs::write(&old_daily, b"old-daily").unwrap();
    }
    let pre_migration_keep = backup_dir.join("rekredb-pre-v3-from-v1-keep.db");
    std::fs::write(&pre_migration_keep, b"pre-migration").unwrap();

    {
        let _db = Database::new(db_path.clone()).unwrap();
    }

    assert_eq!(
        list_files_with_prefix(&backup_dir, "rekredb-auto-").len(),
        MAX_DAILY_BACKUPS
    );
    assert!(!backup_dir.join("rekredb-auto-2024-01-01.db").exists());
    assert!(backup_dir.join("rekredb-auto-2024-01-05.db").exists());
    assert!(pre_migration_keep.exists());

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn export_backup_creates_standalone_db_overwrites_and_rejects_active_db() {
    let temp_dir = create_temp_test_dir("export");
    let db_path = temp_dir.join("rekredb.db");
    let export_path = temp_dir.join("exports").join("manual.db");

    let db = Database::new(db_path.clone()).unwrap();
    db.add_zamestnanec("Peter", "Export", None).unwrap();
    let zam_id = db.get_zamestnanci(None).unwrap()[0].id;
    db.add_doklad(150.0, "2025-05-01", "Schválené", "export", 2025, zam_id)
        .unwrap();

    assert!(db.export_backup(&db_path).is_err());

    db.export_backup(&export_path).unwrap();
    assert!(export_path.exists());

    {
        let exported_conn = Connection::open(&export_path).unwrap();
        let count: i64 = exported_conn
            .query_row("SELECT COUNT(*) FROM Zamestnanci", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }

    db.add_zamestnanec("Jana", "Druhá", None).unwrap();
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
fn restore_backup_validates_schema_fk_version_wal_and_upgrades_v1_safely() {
    let temp_dir = create_temp_test_dir("restore");
    let db_path = temp_dir.join("rekredb.db");
    let backup_dir = temp_dir.join("backups");

    let db = Database::new(db_path.clone()).unwrap();
    db.add_zamestnanec("Aktuálny", "Používateľ", None).unwrap();

    // 1) Reject invalid non-SQLite file
    let invalid_file = temp_dir.join("invalid.db");
    std::fs::write(&invalid_file, b"not a sqlite file").unwrap();
    assert!(db.restore_backup(&invalid_file).is_err());
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Aktuálny");

    // 2) Reject valid SQLite DB missing required tables
    let wrong_schema = temp_dir.join("wrong-schema.db");
    {
        let conn = Connection::open(&wrong_schema).unwrap();
        conn.execute_batch("CREATE TABLE Other (id INTEGER PRIMARY KEY);")
            .unwrap();
    }
    assert!(db.restore_backup(&wrong_schema).is_err());
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Aktuálny");

    // 3) Reject valid SQLite DB with right table names but missing required columns
    let missing_cols = temp_dir.join("missing-cols.db");
    {
        let conn = Connection::open(&missing_cols).unwrap();
        conn.execute_batch(
            "PRAGMA user_version = 3;
             CREATE TABLE Zamestnanci (ID INTEGER PRIMARY KEY);
             CREATE TABLE Doklady (ID INTEGER PRIMARY KEY);
             CREATE TABLE SportDoklady (ID INTEGER PRIMARY KEY);",
        )
        .unwrap();
    }
    assert!(db.restore_backup(&missing_cols).is_err());
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Aktuálny");

    // 4) Reject backup from a newer schema version (> LATEST_SCHEMA_VERSION)
    let future_backup = temp_dir.join("future-backup.db");
    {
        let mut conn = Connection::open(&future_backup).unwrap();
        Database::run_migrations(&mut conn).unwrap();
        conn.execute_batch(&format!("PRAGMA user_version = {};", LATEST_SCHEMA_VERSION + 1))
            .unwrap();
    }
    assert!(db
        .restore_backup(&future_backup)
        .unwrap_err()
        .to_string()
        .contains("novšej verzie"));
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Aktuálny");

    // 5) Reject backup with foreign-key violation (orphan Doklad)
    let broken_fk = temp_dir.join("broken-fk.db");
    {
        let mut conn = Connection::open(&broken_fk).unwrap();
        Database::run_migrations(&mut conn).unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = OFF;
             INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID)
             VALUES (100.0, 55.0, '2025-05-01', 'Schválené', 'orphan', 2025, 9999);",
        )
        .unwrap();
    }
    assert!(db.restore_backup(&broken_fk).is_err());
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Aktuálny");

    // 6) Reject restoring from the active DB path itself
    assert!(db.restore_backup(&db_path).is_err());

    // 7) Restore from a WAL-mode source DB that has uncheckpointed WAL frames
    let wal_source = temp_dir.join("wal-source.db");
    let wal_holder = Connection::open(&wal_source).unwrap();
    Database::configure_connection(&wal_holder).unwrap();
    let mut wal_writer = Connection::open(&wal_source).unwrap();
    Database::configure_connection(&wal_writer).unwrap();
    Database::run_migrations(&mut wal_writer).unwrap();
    wal_writer
        .execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES ('Walový', 'Záznam')",
            [],
        )
        .unwrap();
    // Keep wal_holder open so WAL is not auto-checkpointed on close
    db.restore_backup(&wal_source).unwrap();
    drop(wal_writer);
    drop(wal_holder);
    assert_eq!(db.get_zamestnanci(None).unwrap()[0].meno, "Walový");

    // 8) Restore from a valid v1 backup, upgrading schema to LATEST_SCHEMA_VERSION and saving pre-restore backup
    let v1_backup = temp_dir.join("legacy-v1-backup.db");
    {
        let conn = Connection::open(&v1_backup).unwrap();
        conn.execute_batch(
            "PRAGMA user_version = 1;
             CREATE TABLE Zamestnanci (Meno TEXT NOT NULL, Priezvisko TEXT NOT NULL, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE);
             CREATE TABLE Doklady (Suma NUMERIC NOT NULL, Preplatene NUMERIC, Datum DATE, Schvalene TEXT, Poznamka TEXT, Rok INTEGER NOT NULL, ZAM_ID INTEGER NOT NULL, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE, FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE);
             CREATE TABLE SportDoklady (Suma NUMERIC NOT NULL, Preplatene NUMERIC NOT NULL, Datum DATE, Schvalene TEXT NOT NULL DEFAULT 'Čakajúce', Poznamka TEXT NOT NULL DEFAULT '', Rok INTEGER NOT NULL, ZAM_ID INTEGER NOT NULL, DietaMeno TEXT NOT NULL DEFAULT '', DietaPriezvisko TEXT NOT NULL DEFAULT '', DietaDatumNarodenia TEXT NOT NULL DEFAULT '', OrganizaciaNazov TEXT NOT NULL DEFAULT '', ObdobieOd TEXT NOT NULL DEFAULT '', ObdobieDo TEXT NOT NULL DEFAULT '', Clenstvo6M INTEGER NOT NULL DEFAULT 0, TrvalyPobytSR INTEGER NOT NULL DEFAULT 1, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE, FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE);
             INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES ('Obnovený', 'Zamestnanec');",
        )
        .unwrap();
    }

    db.restore_backup(&v1_backup).unwrap();

    let zams = db.get_zamestnanci(None).unwrap();
    assert_eq!(zams.len(), 1);
    assert_eq!(zams[0].meno, "Obnovený");

    let pre_restore_files = list_files_with_prefix(&backup_dir, "rekredb-pre-restore-");
    assert_eq!(pre_restore_files.len(), 2);

    drop(db);
    let upgraded_conn = Connection::open(&db_path).unwrap();
    let version: i32 = upgraded_conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap();
    assert_eq!(version, LATEST_SCHEMA_VERSION);

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn classify_and_import_zamestnanci_handles_duplicates_archived_invalid_and_commits_atomically() {
    let db = test_db();
    db.add_zamestnanec("Ján", "Aktívny", None).unwrap();
    db.add_zamestnanec("Mária", "Archivovaná", None).unwrap();
    let archived_id = db
        .get_zamestnanci(None)
        .unwrap()
        .into_iter()
        .find(|z| z.priezvisko == "Archivovaná")
        .unwrap()
        .id;
    db.archive_zamestnanec(archived_id).unwrap();

    let raw_rows = vec![
        ImportCandidateRow {
            row_number: 2,
            meno: "  Peter ".to_string(),
            priezvisko: " Nový  ".to_string(),
            uvazok_percent: Ok(50.0),
        },
        ImportCandidateRow {
            row_number: 3,
            meno: "ján".to_string(),
            priezvisko: "AKTÍVNY".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 4,
            meno: "mária".to_string(),
            priezvisko: "archivovaná".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 5,
            meno: "peter".to_string(),
            priezvisko: "nový".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 6,
            meno: "   ".to_string(),
            priezvisko: "BezMena".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 7,
            meno: "BezPriezviska".to_string(),
            priezvisko: "".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 8,
            meno: "  ".to_string(),
            priezvisko: " ".to_string(),
            uvazok_percent: Ok(100.0),
        },
        ImportCandidateRow {
            row_number: 9,
            meno: "Zlý".to_string(),
            priezvisko: "Úväzok".to_string(),
            uvazok_percent: Err(()),
        },
        ImportCandidateRow {
            row_number: 10,
            meno: "Eva".to_string(),
            priezvisko: "Čierna".to_string(),
            uvazok_percent: Ok(33.33),
        },
    ];

    let (preview_rows, summary) = db.classify_employee_import(raw_rows.clone()).unwrap();
    assert_eq!(preview_rows.len(), 9);
    assert_eq!(summary.valid_count, 2);
    assert_eq!(summary.duplicate_active_count, 1);
    assert_eq!(summary.duplicate_archived_count, 1);
    assert_eq!(summary.duplicate_in_file_count, 1);
    assert_eq!(summary.invalid_count, 4);

    assert_eq!(preview_rows[0].status, ImportRowStatus::Valid);
    assert_eq!(preview_rows[0].meno, "Peter");
    assert_eq!(preview_rows[0].priezvisko, "Nový");
    assert!(approx_eq(preview_rows[0].uvazok_percent, 50.0));
    assert_eq!(preview_rows[0].reason, None);

    assert_eq!(preview_rows[1].status, ImportRowStatus::DuplicateActive);
    assert_eq!(
        preview_rows[1].reason.as_deref(),
        Some("Už existuje medzi aktívnymi")
    );

    assert_eq!(preview_rows[2].status, ImportRowStatus::DuplicateArchived);
    assert_eq!(
        preview_rows[2].reason.as_deref(),
        Some("Existuje v archíve")
    );

    assert_eq!(preview_rows[3].status, ImportRowStatus::DuplicateInFile);
    assert_eq!(
        preview_rows[3].reason.as_deref(),
        Some("Duplicitný riadok v súbore")
    );

    assert_eq!(preview_rows[4].status, ImportRowStatus::Invalid);
    assert_eq!(preview_rows[4].reason.as_deref(), Some("Chýba meno"));

    assert_eq!(preview_rows[5].status, ImportRowStatus::Invalid);
    assert_eq!(preview_rows[5].reason.as_deref(), Some("Chýba priezvisko"));

    assert_eq!(preview_rows[6].status, ImportRowStatus::Invalid);
    assert_eq!(
        preview_rows[6].reason.as_deref(),
        Some("Chýba meno a priezvisko")
    );

    assert_eq!(preview_rows[7].status, ImportRowStatus::Invalid);
    assert_eq!(
        preview_rows[7].reason.as_deref(),
        Some("Neplatný úväzok (povolené 0,01 – 100 %)")
    );

    assert_eq!(preview_rows[8].status, ImportRowStatus::Valid);
    assert!(approx_eq(preview_rows[8].uvazok_percent, 33.33));

    // Preview must not have mutated DB
    assert_eq!(db.get_zamestnanci(None).unwrap().len(), 2);

    // Commit imports only the 2 valid rows with their UvazokPercent values
    let commit = db.import_zamestnanci(raw_rows.clone()).unwrap();
    assert_eq!(commit.imported_count, 2);
    assert_eq!(commit.skipped_duplicate_active, 1);
    assert_eq!(commit.skipped_duplicate_archived, 1);
    assert_eq!(commit.skipped_duplicate_in_file, 1);
    assert_eq!(commit.skipped_invalid, 4);

    let all = db.get_zamestnanci(None).unwrap();
    assert_eq!(all.len(), 4);
    let peter = all
        .iter()
        .find(|z| z.meno == "Peter" && z.priezvisko == "Nový")
        .unwrap();
    assert!(approx_eq(peter.uvazok_percent, 50.0));
    let eva = all
        .iter()
        .find(|z| z.meno == "Eva" && z.priezvisko == "Čierna")
        .unwrap();
    assert!(approx_eq(eva.uvazok_percent, 33.33));

    // Re-committing same rows imports 0 (now classified as duplicate_active)
    let second_commit = db.import_zamestnanci(raw_rows).unwrap();
    assert_eq!(second_commit.imported_count, 0);
    assert_eq!(second_commit.skipped_duplicate_active, 4);
    assert_eq!(second_commit.skipped_duplicate_archived, 1);
    assert_eq!(second_commit.skipped_duplicate_in_file, 0);
    assert_eq!(second_commit.skipped_invalid, 4);
}

#[test]
fn uvazok_validation_ceiling_rounding_and_part_time_capping_and_recalculation() {
    // Ceiling rounding to nearest eurocent per Slovak Labor Code § 152a / § 152b
    assert_eq!(Database::annual_limit_cents_for_uvazok(100.0), 27_500);
    assert_eq!(Database::annual_limit_cents_for_uvazok(75.0), 20_625);
    assert_eq!(Database::annual_limit_cents_for_uvazok(50.0), 13_750);
    assert_eq!(Database::annual_limit_cents_for_uvazok(33.33), 9_166);

    // Validation bounds
    assert!(approx_eq(
        Database::validate_uvazok_percent(100.0).unwrap(),
        100.0
    ));
    assert!(approx_eq(
        Database::validate_uvazok_percent(0.01).unwrap(),
        0.01
    ));
    assert!(approx_eq(
        Database::validate_uvazok_percent(33.334).unwrap(),
        33.33
    ));
    assert!(Database::validate_uvazok_percent(0.0).is_err());
    assert!(Database::validate_uvazok_percent(0.004).is_err());
    assert!(Database::validate_uvazok_percent(-10.0).is_err());
    assert!(Database::validate_uvazok_percent(100.01).is_err());
    assert!(Database::validate_uvazok_percent(f64::NAN).is_err());
    assert!(Database::validate_uvazok_percent(f64::INFINITY).is_err());

    let db = test_db();
    db.add_zamestnanec("Anna", "Skrátená", Some(50.0)).unwrap();
    let zam = &db.get_zamestnanci(Some(2025)).unwrap()[0];
    assert!(approx_eq(zam.uvazok_percent, 50.0));
    let zam_id = zam.id;

    // Editing without uvazok_percent preserves existing 50.0%
    db.edit_zamestnanec(zam_id, "Anna", "Skrátená-Nová", None)
        .unwrap();
    assert!(approx_eq(
        db.get_zamestnanec(zam_id).unwrap().uvazok_percent,
        50.0
    ));

    // €400 approved doklad & sport doklad each cap at 137.50 (50% of 275.00)
    db.add_doklad(400.0, "2025-05-01", "Schválené", "d1", 2025, zam_id)
        .unwrap();
    db.add_sport_doklad(
        400.0,
        "2025-05-02",
        "Schválené",
        "s1",
        2025,
        zam_id,
        "Adam",
        "Test",
        "",
        "Klub",
        "",
        "",
        1,
        1,
    )
    .unwrap();
    let doklad_id = db.get_doklady(zam_id, 2025).unwrap()[0].id;
    let sport_id = db.get_sport_doklady(zam_id, 2025).unwrap()[0].id;
    assert!(approx_eq(db.get_doklad(doklad_id).unwrap().preplatene, 137.50));
    assert!(approx_eq(
        db.get_sport_doklad(sport_id).unwrap().preplatene,
        137.50
    ));

    // Raising úväzok to 100% -> preview shows 137.50 -> 220.00, recalc updates to 220.00
    db.edit_zamestnanec(zam_id, "Anna", "Skrátená-Nová", Some(100.0))
        .unwrap();
    let up_preview = db.preview_recalculate_year("doklady", zam_id, 2025).unwrap();
    assert_eq!(up_preview.affected_count, 1);
    assert!(approx_eq(up_preview.current_total, 137.50));
    assert!(approx_eq(up_preview.recalculated_total, 220.00));
    assert_eq!(
        db.recalculate_year_vouchers("doklady", zam_id, 2025)
            .unwrap(),
        1
    );
    assert!(approx_eq(db.get_doklad(doklad_id).unwrap().preplatene, 220.00));

    // Lowering úväzok to 33.33% (cap 91.66) -> preview shows 220.00 -> 91.66, recalc lowers it
    db.edit_zamestnanec(zam_id, "Anna", "Skrátená-Nová", Some(33.33))
        .unwrap();
    let down_preview = db.preview_recalculate_year("doklady", zam_id, 2025).unwrap();
    assert_eq!(down_preview.affected_count, 1);
    assert!(approx_eq(down_preview.current_total, 220.00));
    assert!(approx_eq(down_preview.recalculated_total, 91.66));
    assert_eq!(
        db.recalculate_year_vouchers("doklady", zam_id, 2025)
            .unwrap(),
        1
    );
    assert!(approx_eq(db.get_doklad(doklad_id).unwrap().preplatene, 91.66));

    // Sport recalculation also lowers 137.50 -> 91.66
    let sport_preview = db.preview_recalculate_year("sport", zam_id, 2025).unwrap();
    assert_eq!(sport_preview.affected_count, 1);
    assert!(approx_eq(sport_preview.recalculated_total, 91.66));
    assert_eq!(
        db.recalculate_year_vouchers("sport", zam_id, 2025).unwrap(),
        1
    );
    assert!(approx_eq(
        db.get_sport_doklad(sport_id).unwrap().preplatene,
        91.66
    ));
}

#[test]
fn migration_v3_to_v4_backfills_uvazok_100_and_v3_backup_restores_cleanly() {
    let temp_dir = create_temp_test_dir("v3-to-v4");

    // 1) Create a v3 DB (no UvazokPercent column)
    let v3_db_path = temp_dir.join("v3.db");
    {
        let conn = Connection::open(&v3_db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE Zamestnanci (
                Meno TEXT NOT NULL,
                Priezvisko TEXT NOT NULL,
                ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                Archivovany INTEGER NOT NULL DEFAULT 0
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
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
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
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
            );
            PRAGMA user_version = 3;
            INSERT INTO Zamestnanci (Meno, Priezvisko, Archivovany) VALUES ('Pavol', 'Tretí', 0);",
        )
        .unwrap();
    }

    // Keep an untouched copy of v3 for restore test
    let v3_backup_path = temp_dir.join("v3-backup.db");
    std::fs::copy(&v3_db_path, &v3_backup_path).unwrap();

    // 2) Opening v3 DB upgrades to v4 and backfills UvazokPercent = 100.0
    {
        let db = Database::new(v3_db_path.clone()).unwrap();
        assert_eq!(db.schema_version().unwrap(), LATEST_SCHEMA_VERSION);
        let zams = db.get_zamestnanci(None).unwrap();
        assert_eq!(zams.len(), 1);
        assert_eq!(zams[0].meno, "Pavol");
        assert!(approx_eq(zams[0].uvazok_percent, 100.0));
    }

    // 3) Restoring a v3 backup into an active v4 DB succeeds and migrates UvazokPercent = 100.0
    let active_path = temp_dir.join("active-v4.db");
    {
        let active_db = Database::new(active_path).unwrap();
        active_db
            .add_zamestnanec("Iný", "Človek", Some(50.0))
            .unwrap();
        active_db.restore_backup(&v3_backup_path).unwrap();
        assert_eq!(active_db.schema_version().unwrap(), LATEST_SCHEMA_VERSION);
        let zams = active_db.get_zamestnanci(None).unwrap();
        assert_eq!(zams.len(), 1);
        assert_eq!(zams[0].meno, "Pavol");
        assert!(approx_eq(zams[0].uvazok_percent, 100.0));
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}


#[test]
fn restore_backup_supports_legacy_electron_v0_database_without_sport_table() {
    let temp_dir = create_temp_test_dir("restore-v0-electron");
    let v0_backup_path = temp_dir.join("electron-v0-rekredb.db");

    {
        let conn = Connection::open(&v0_backup_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE Zamestnanci (
                Meno TEXT NOT NULL,
                Priezvisko TEXT NOT NULL,
                ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE
            );
            CREATE TABLE Doklady (
                Suma NUMERIC NOT NULL,
                Preplatene NUMERIC,
                Datum TEXT,
                Schvalene TEXT,
                Poznamka TEXT,
                Rok INTEGER NOT NULL,
                ZAM_ID INTEGER NOT NULL,
                ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
            );
            PRAGMA user_version = 0;
            INSERT INTO Zamestnanci (ID, Meno, Priezvisko) VALUES (1, 'Mária', 'Kováčová');
            INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID)
            VALUES (200.0, 110.0, '2024-07-10', 'Schválené', 'Tatry', 2024, 1);",
        )
        .unwrap();
    }

    let active_path = temp_dir.join("active-v4.db");
    {
        let active_db = Database::new(active_path).unwrap();
        active_db
            .add_zamestnanec("Dočasný", "Záznam", Some(50.0))
            .unwrap();

        active_db.restore_backup(&v0_backup_path).unwrap();
        assert_eq!(active_db.schema_version().unwrap(), LATEST_SCHEMA_VERSION);

        let zams = active_db.get_zamestnanci(Some(2024)).unwrap();
        assert_eq!(zams.len(), 1);
        assert_eq!(zams[0].meno, "Mária");
        assert_eq!(zams[0].priezvisko, "Kováčová");
        assert_eq!(zams[0].archivovany, 0);
        assert!(approx_eq(zams[0].uvazok_percent, 100.0));
        assert_eq!(zams[0].doklady_count, 1);

        let docs = active_db.get_doklady(1, 2024).unwrap();
        assert_eq!(docs.len(), 1);
        assert!(approx_eq(docs[0].preplatene, 110.0));

        // Migrated DB supports SportDoklady immediately after restore
        active_db
            .add_sport_doklad(
                100.0,
                "2025-05-01",
                "Schválené",
                "Futbal",
                2025,
                1,
                "Jakub",
                "Kováč",
                "2014-03-15",
                "ŠK",
                "2025-01-01",
                "2025-06-30",
                1,
                1,
            )
            .unwrap();
        let sport_docs = active_db.get_sport_doklady(1, 2025).unwrap();
        assert_eq!(sport_docs.len(), 1);
        assert!(approx_eq(sport_docs[0].preplatene, 55.0));
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}
