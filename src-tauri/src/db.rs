use rusqlite::{Connection, Result as SqliteResult};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Zamestnanec {
    #[serde(rename = "ID")]
    pub id: i32,
    #[serde(rename = "Meno")]
    pub meno: String,
    #[serde(rename = "Priezvisko")]
    pub priezvisko: String,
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

#[derive(Debug, Serialize, Deserialize)]
pub struct Rok {
    #[serde(rename = "Rok")]
    pub rok: i32,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn new(db_path: PathBuf) -> SqliteResult<Self> {
        let conn = Connection::open(db_path)?;
        let db = Database {
            conn: Mutex::new(conn),
        };
        db.init_tables()?;
        Ok(db)
    }

    fn init_tables(&self) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();

        // Check if tables exist
        let mut stmt = conn.prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('Zamestnanci', 'Doklady')",
        )?;

        let table_exists = stmt.exists([])?;

        if !table_exists {
            // Create Zamestnanci table
            conn.execute(
                "CREATE TABLE Zamestnanci (
                    Meno TEXT NOT NULL,
                    Priezvisko TEXT NOT NULL,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE
                )",
                [],
            )?;

            // Create Doklady table
            conn.execute(
                "CREATE TABLE Doklady (
                    Suma NUMERIC NOT NULL,
                    Preplatene NUMERIC,
                    Datum TEXT DEFAULT '-',
                    Schvalene TEXT,
                    Poznamka TEXT,
                    Rok INTEGER NOT NULL,
                    ZAM_ID INTEGER NOT NULL,
                    ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT UNIQUE,
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
                )",
                [],
            )?;
        } else {
            // Check if Datum column exists in Doklady
            let columns: Vec<String> = conn
                .prepare("PRAGMA table_info(Doklady)")?
                .query_map([], |row| row.get(1))?
                .collect::<Result<Vec<_>, _>>()?;

            if !columns.iter().any(|c| c == "Datum") {
                conn.execute("ALTER TABLE Doklady ADD COLUMN Datum TEXT DEFAULT '-'", [])?;
            }
        }

        Ok(())
    }

    pub fn add_zamestnanec(&self, meno: &str, priezvisko: &str) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();

        // Check if already exists
        let mut stmt = conn.prepare("SELECT 1 FROM Zamestnanci WHERE Meno=? AND Priezvisko=?")?;
        let exists = stmt.exists([meno, priezvisko])?;

        if exists {
            return Err(rusqlite::Error::QueryReturnedNoRows);
        }

        conn.execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko) VALUES (?, ?)",
            [meno, priezvisko],
        )?;

        Ok(())
    }

    pub fn edit_zamestnanec(&self, id: i32, meno: &str, priezvisko: &str) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE Zamestnanci SET Meno=?, Priezvisko=? WHERE ID=?",
            rusqlite::params![meno, priezvisko, id],
        )?;
        Ok(())
    }

    pub fn remove_zamestnanec(&self, id: i32) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM Zamestnanci WHERE ID=?", rusqlite::params![id])?;
        Ok(())
    }

    pub fn get_zamestnanec(&self, id: i32) -> SqliteResult<Zamestnanec> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT ID, Meno, Priezvisko FROM Zamestnanci WHERE ID=?",
            [id],
            |row| {
                Ok(Zamestnanec {
                    id: row.get(0)?,
                    meno: row.get(1)?,
                    priezvisko: row.get(2)?,
                })
            },
        )
    }

    pub fn get_zamestnanci(&self) -> SqliteResult<Vec<Zamestnanec>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT ID, Meno, Priezvisko FROM Zamestnanci")?;

        let zamestnanci = stmt.query_map([], |row| {
            Ok(Zamestnanec {
                id: row.get(0)?,
                meno: row.get(1)?,
                priezvisko: row.get(2)?,
            })
        })?;

        let result = zamestnanci.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn add_doklad(
        &self,
        suma: f64,
        preplatene: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        zam_id: i32,
    ) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![suma, preplatene, datum, schvalene, poznamka, rok, zam_id],
        )?;
        Ok(())
    }

    pub fn update_doklad(
        &self,
        id: i32,
        suma: f64,
        preplatene: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
    ) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE Doklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=? WHERE ID=?",
            rusqlite::params![suma, preplatene, datum, schvalene, poznamka, rok, id],
        )?;
        Ok(())
    }

    pub fn remove_doklad(&self, id: i32) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM Doklady WHERE ID=?", rusqlite::params![id])?;
        Ok(())
    }

    pub fn get_doklad(&self, id: i32) -> SqliteResult<Doklad> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ID=?",
            [id],
            |row| {
                Ok(Doklad {
                    id: row.get(0)?,
                    suma: row.get(1)?,
                    preplatene: row.get(2)?,
                    datum: row.get(3)?,
                    schvalene: row.get(4)?,
                    poznamka: row.get(5)?,
                    rok: row.get(6)?,
                    zam_id: row.get(7)?,
                })
            },
        )
    }

    pub fn get_doklady(&self, zam_id: i32, rok: i32) -> SqliteResult<Vec<Doklad>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], |row| {
            Ok(Doklad {
                id: row.get(0)?,
                suma: row.get(1)?,
                preplatene: row.get(2)?,
                datum: row.get(3)?,
                schvalene: row.get(4)?,
                poznamka: row.get(5)?,
                rok: row.get(6)?,
                zam_id: row.get(7)?,
            })
        })?;

        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_roky(&self) -> SqliteResult<Vec<Rok>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM Doklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| {
            Ok(Rok {
                rok: row.get(0)?,
            })
        })?;

        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }
}
