use super::*;
use rusqlite::params;

fn approx_eq(a: f64, b: f64) -> bool {
    (a - b).abs() < 1e-9
}

fn test_db() -> Database {
    let mut conn = Connection::open_in_memory().expect("open in-memory db");
    Database::run_migrations(&mut conn).expect("run migrations");
    let db = Database {
        conn: Mutex::new(conn),
    };
    db
}

fn insert_zam(db: &Database, meno: &str, priezvisko: &str) -> i32 {
    let conn = db.conn.lock().unwrap();
    conn.execute(
        "INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES (?, ?)",
        params![meno, priezvisko],
    )
    .unwrap();
    conn.last_insert_rowid() as i32
}

fn insert_doklad(db: &Database, zam_id: i32, rok: i32, suma: f64, preplatene: Option<f64>) {
    let conn = db.conn.lock().unwrap();
    conn.execute(
        "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, '-', 'Schválené', '', ?, ?)",
        params![suma, preplatene, rok, zam_id],
    )
    .unwrap();
}

fn insert_doklad_with_date(
    db: &Database,
    zam_id: i32,
    rok: i32,
    suma: f64,
    preplatene: f64,
    datum: &str,
) {
    let normalized = Database::normalize_date_to_iso(datum);

    let conn = db.conn.lock().unwrap();
    conn.execute(
        "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, 'Schválené', '', ?, ?)",
        params![suma, preplatene, normalized, rok, zam_id],
    )
    .unwrap();
}

fn insert_sport_doklad_with_date(
    db: &Database,
    zam_id: i32,
    rok: i32,
    suma: f64,
    preplatene: f64,
    datum: &str,
) {
    let normalized = Database::normalize_date_to_iso(datum);

    let conn = db.conn.lock().unwrap();
    conn.execute(
        "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, 'Schválené', '', ?, ?)",
        params![suma, preplatene, normalized, rok, zam_id],
    )
    .unwrap();
}

#[test]
fn get_zamestnanci_report_includes_all_employees_with_zero_totals() {
    let db = test_db();
    let id_a = insert_zam(&db, "Anna", "BezDokladov");
    let id_b = insert_zam(&db, "Boris", "MaDoklady");
    insert_doklad(&db, id_b, 2025, 100.0, Some(55.0));

    let report = db.get_zamestnanci_report(2025).unwrap();

    let row_a = report.iter().find(|r| r.id == id_a).unwrap();
    assert!(approx_eq(row_a.total_suma, 0.0));
    assert!(approx_eq(row_a.total_preplatene, 0.0));
}

#[test]
fn get_zamestnanci_report_sums_only_selected_year_and_handles_null_preplatene() {
    let db = test_db();
    let id = insert_zam(&db, "Jozef", "Test");

    insert_doklad(&db, id, 2025, 100.0, Some(55.0));
    insert_doklad(&db, id, 2025, 200.0, None);

    insert_doklad(&db, id, 2024, 999.0, Some(275.0));

    let report = db.get_zamestnanci_report(2025).unwrap();
    let row = report.iter().find(|r| r.id == id).unwrap();

    assert!(approx_eq(row.total_suma, 300.0));
    assert!(approx_eq(row.total_preplatene, 55.0));
}

#[test]
fn get_zamestnanci_report_orders_case_insensitive_by_surname_then_name() {
    let db = test_db();

    insert_zam(&db, "a", "smith");
    insert_zam(&db, "B", "Smith");
    insert_zam(&db, "C", "Adams");

    let report = db.get_zamestnanci_report(2025).unwrap();
    let names: Vec<String> = report
        .into_iter()
        .map(|r| format!("{} {}", r.priezvisko, r.meno))
        .collect();

    assert_eq!(names, vec!["Adams C", "smith a", "Smith B"]);
}

#[test]
fn get_monthly_doklady_report_matches_iso_and_legacy_dot_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Marta", "Mesiacova");

    insert_doklad_with_date(&db, id, 2025, 100.0, 55.0, "2025-02-10");
    insert_doklad_with_date(&db, id, 2025, 80.0, 44.0, "5.2.2025");
    insert_doklad_with_date(&db, id, 2025, 200.0, 110.0, "2025-03-01");

    let report = db.get_monthly_doklady_report(2025, 2).unwrap();
    assert_eq!(report.len(), 1);

    let row = &report[0];
    assert_eq!(row.id, id);
    assert!(approx_eq(row.total_preplatene, 99.0));
    assert_eq!(row.doklady_count, 2);
}

#[test]
fn get_monthly_sport_report_matches_iso_and_legacy_dot_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Peter", "Sportovy");

    insert_sport_doklad_with_date(&db, id, 2025, 100.0, 55.0, "2025-11-15");
    insert_sport_doklad_with_date(&db, id, 2025, 60.0, 33.0, "7.11.2025");
    insert_sport_doklad_with_date(&db, id, 2025, 120.0, 66.0, "2025-10-09");

    let report = db.get_monthly_sport_report(2025, 11).unwrap();
    assert_eq!(report.len(), 1);

    let row = &report[0];
    assert_eq!(row.id, id);
    assert!(approx_eq(row.total_preplatene, 88.0));
    assert_eq!(row.doklady_count, 2);
}

#[test]
fn get_monthly_doklady_report_matches_trimmed_and_non_padded_iso_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Karol", "Iso");

    insert_doklad_with_date(&db, id, 2025, 100.0, 55.0, " 2025-2-7 ");
    insert_doklad_with_date(&db, id, 2025, 80.0, 44.0, "2025-02-12");
    insert_doklad_with_date(&db, id, 2025, 70.0, 38.5, "2025-3-1");

    let report = db.get_monthly_doklady_report(2025, 2).unwrap();
    assert_eq!(report.len(), 1);

    let row = &report[0];
    assert_eq!(row.id, id);
    assert!(approx_eq(row.total_preplatene, 99.0));
    assert_eq!(row.doklady_count, 2);
}

#[test]
fn get_monthly_sport_report_matches_trimmed_and_non_padded_iso_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Milan", "IsoSport");

    insert_sport_doklad_with_date(&db, id, 2025, 100.0, 55.0, " 2025-11-9 ");
    insert_sport_doklad_with_date(&db, id, 2025, 60.0, 33.0, "2025-11-20");
    insert_sport_doklad_with_date(&db, id, 2025, 90.0, 49.5, "2025-10-01");

    let report = db.get_monthly_sport_report(2025, 11).unwrap();
    assert_eq!(report.len(), 1);

    let row = &report[0];
    assert_eq!(row.id, id);
    assert!(approx_eq(row.total_preplatene, 88.0));
    assert_eq!(row.doklady_count, 2);
}

#[test]
fn get_monthly_doklady_report_matches_slash_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Slash", "Doklady");

    insert_doklad_with_date(&db, id, 2025, 100.0, 55.0, "15/02/2025");
    insert_doklad_with_date(&db, id, 2025, 90.0, 49.5, "03/03/2025");

    let report = db.get_monthly_doklady_report(2025, 2).unwrap();
    assert_eq!(report.len(), 1);
    assert!(approx_eq(report[0].total_preplatene, 55.0));
    assert_eq!(report[0].doklady_count, 1);
}

#[test]
fn get_monthly_sport_report_matches_slash_dates() {
    let db = test_db();
    let id = insert_zam(&db, "Slash", "Sport");

    insert_sport_doklad_with_date(&db, id, 2025, 80.0, 44.0, "09/11/2025");
    insert_sport_doklad_with_date(&db, id, 2025, 60.0, 33.0, "09/10/2025");

    let report = db.get_monthly_sport_report(2025, 11).unwrap();
    assert_eq!(report.len(), 1);
    assert!(approx_eq(report[0].total_preplatene, 44.0));
    assert_eq!(report[0].doklady_count, 1);
}

#[test]
fn normalize_date_to_iso_handles_timestamps_and_separators() {
    assert_eq!(Database::normalize_date_to_iso("2025-02-03T10:11:12"), Some("2025-02-03".to_string()));
    assert_eq!(Database::normalize_date_to_iso("2025-2-3 08:00:00"), Some("2025-02-03".to_string()));
    assert_eq!(Database::normalize_date_to_iso("03/02/2025"), Some("2025-02-03".to_string()));
    assert_eq!(Database::normalize_date_to_iso("3.2.2025"), Some("2025-02-03".to_string()));
}

#[test]
fn normalize_date_to_iso_rejects_invalid_values() {
    assert_eq!(Database::normalize_date_to_iso(""), None);
    assert_eq!(Database::normalize_date_to_iso("-"), None);
    assert_eq!(Database::normalize_date_to_iso("2025-13-01"), None);
    assert_eq!(Database::normalize_date_to_iso("32/01/2025"), None);
    assert_eq!(Database::normalize_date_to_iso("not-a-date"), None);
}

#[test]
fn get_monthly_doklady_report_ignores_other_year_and_zero_totals() {
    let db = test_db();
    let id = insert_zam(&db, "Year", "Boundary");

    insert_doklad_with_date(&db, id, 2025, 100.0, 0.0, "15/02/2025");
    insert_doklad_with_date(&db, id, 2024, 120.0, 66.0, "15/02/2024");

    let report_2025 = db.get_monthly_doklady_report(2025, 2).unwrap();
    let report_2024 = db.get_monthly_doklady_report(2024, 2).unwrap();

    assert!(report_2025.is_empty());
    assert_eq!(report_2024.len(), 1);
    assert!(approx_eq(report_2024[0].total_preplatene, 66.0));
}

#[test]
fn get_monthly_sport_report_aggregates_mixed_formats_same_month() {
    let db = test_db();
    let id = insert_zam(&db, "Mixed", "Formats");

    insert_sport_doklad_with_date(&db, id, 2025, 100.0, 55.0, "2025-09-01");
    insert_sport_doklad_with_date(&db, id, 2025, 100.0, 55.0, "1.9.2025");
    insert_sport_doklad_with_date(&db, id, 2025, 100.0, 55.0, "01/09/2025");

    let report = db.get_monthly_sport_report(2025, 9).unwrap();
    assert_eq!(report.len(), 1);
    assert!(approx_eq(report[0].total_preplatene, 165.0));
    assert_eq!(report[0].doklady_count, 3);
}
