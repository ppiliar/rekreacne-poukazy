use super::*;
use rusqlite::params;

fn approx_eq(a: f64, b: f64) -> bool {
    (a - b).abs() < 1e-9
}

fn test_db() -> Database {
    let conn = Connection::open_in_memory().expect("open in-memory db");
    let db = Database {
        conn: Mutex::new(conn),
    };
    db.init_tables().expect("init tables");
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
