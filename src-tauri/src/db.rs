use rusqlite::{Connection, Result as SqliteResult};
use rusqlite_migration::{M, Migrations};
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
}

impl Database {
    pub fn new(db_path: PathBuf) -> SqliteResult<Self> {
        let mut conn = Connection::open(db_path)?;
        Self::run_migrations(&mut conn)?;
        let db = Database {
            conn: Mutex::new(conn),
        };
        Ok(db)
    }

    fn run_migrations(conn: &mut Connection) -> SqliteResult<()> {
        let migrations = Self::schema_migrations();
        migrations.to_latest(conn).map_err(|e| {
            rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(e.to_string())))
        })?;

        Ok(())
    }

    fn schema_migrations() -> Migrations<'static> {
        Migrations::new(vec![M::up(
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
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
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
                FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
            );",
        )])
    }

    fn normalize_date_to_iso(datum: &str) -> Option<String> {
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
            } else {
                // D-M-YYYY
                (
                    parts[2].parse::<i32>().ok()?,
                    parts[1].parse::<u32>().ok()?,
                    parts[0].parse::<u32>().ok()?,
                )
            };

            if year > 0 && (1..=12).contains(&month) && (1..=31).contains(&day) {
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

    fn normalize_or_preserve_date(datum: &str) -> Option<String> {
        if let Some(iso) = Self::normalize_date_to_iso(datum) {
            return Some(iso);
        }

        let trimmed = datum.trim();
        if trimmed.is_empty() || trimmed == "-" {
            None
        } else {
            Some(trimmed.to_string())
        }
    }

    fn round2(value: f64) -> f64 {
        (value * 100.0).round() / 100.0
    }

    fn sport_cap_max() -> f64 {
        275.0
    }

    fn sport_rate() -> f64 {
        0.55
    }

    fn sum_sport_preplatene_schvalene_excluding(&self, zam_id: i32, rok: i32, exclude_id: Option<i32>) -> SqliteResult<f64> {
        let conn = self.conn.lock().unwrap();

        let sql = if exclude_id.is_some() {
            "SELECT COALESCE(SUM(Preplatene), 0) FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené' AND ID<>?"
        } else {
            "SELECT COALESCE(SUM(Preplatene), 0) FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené'"
        };

        let sum: f64 = if let Some(id) = exclude_id {
            conn.query_row(sql, rusqlite::params![zam_id, rok, id], |row| row.get(0))?
        } else {
            conn.query_row(sql, rusqlite::params![zam_id, rok], |row| row.get(0))?
        };

        Ok(sum)
    }

    fn compute_sport_preplatene(&self, zam_id: i32, rok: i32, suma: f64, schvalene: &str, exclude_id: Option<i32>) -> SqliteResult<f64> {
        if schvalene == "Zamietnuté" {
            return Ok(0.0);
        }

        let requested = Self::round2(suma.max(0.0) * Self::sport_rate());
        if requested <= 0.0 {
            return Ok(0.0);
        }

        let used = self.sum_sport_preplatene_schvalene_excluding(zam_id, rok, exclude_id)?;
        let remaining = Self::round2((Self::sport_cap_max() - used).max(0.0));
        Ok(Self::round2(requested.min(remaining)))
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

    pub fn get_zamestnanci_report(&self, rok: i32) -> SqliteResult<Vec<ZamestnanecReportRow>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(COALESCE(d.Suma, 0)), 0) AS TotalSuma, \
                COALESCE(SUM(COALESCE(d.Preplatene, 0)), 0) AS TotalPreplatene \
            FROM Zamestnanci z \
            LEFT JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? \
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
        preplatene: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        zam_id: i32,
    ) -> SqliteResult<()> {
        let normalized = Self::normalize_or_preserve_date(datum);

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![suma, preplatene, normalized, schvalene, poznamka, rok, zam_id],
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
        let normalized = Self::normalize_or_preserve_date(datum);

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE Doklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=? WHERE ID=?",
            rusqlite::params![suma, preplatene, normalized, schvalene, poznamka, rok, id],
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
    ) -> SqliteResult<()> {
        let normalized = Self::normalize_or_preserve_date(datum);
        let preplatene = self.compute_sport_preplatene(zam_id, rok, suma, schvalene, None)?;

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![
                suma,
                preplatene,
                normalized,
                schvalene,
                poznamka,
                rok,
                zam_id,
                dieta_meno,
                dieta_priezvisko,
                dieta_datum_narodenia,
                organizacia_nazov,
                obdobie_od,
                obdobie_do,
                clenstvo_6m,
                trvaly_pobyt_sr
            ],
        )?;
        Ok(())
    }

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
    ) -> SqliteResult<()> {
        let normalized = Self::normalize_or_preserve_date(datum);
        let preplatene = self.compute_sport_preplatene(zam_id, rok, suma, schvalene, Some(id))?;

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE SportDoklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=?, ZAM_ID=?, DietaMeno=?, DietaPriezvisko=?, DietaDatumNarodenia=?, OrganizaciaNazov=?, ObdobieOd=?, ObdobieDo=?, Clenstvo6M=?, TrvalyPobytSR=? WHERE ID=?",
            rusqlite::params![
                suma,
                preplatene,
                normalized,
                schvalene,
                poznamka,
                rok,
                zam_id,
                dieta_meno,
                dieta_priezvisko,
                dieta_datum_narodenia,
                organizacia_nazov,
                obdobie_od,
                obdobie_do,
                clenstvo_6m,
                trvaly_pobyt_sr,
                id
            ],
        )?;
        Ok(())
    }

    pub fn remove_sport_doklad(&self, id: i32) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM SportDoklady WHERE ID=?", rusqlite::params![id])?;
        Ok(())
    }

    pub fn get_sport_doklad(&self, id: i32) -> SqliteResult<SportDoklad> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ID=?",
            [id],
            |row| {
                Ok(SportDoklad {
                    id: row.get(0)?,
                    suma: row.get(1)?,
                    preplatene: row.get(2)?,
                    datum: row.get(3)?,
                    schvalene: row.get(4)?,
                    poznamka: row.get(5)?,
                    rok: row.get(6)?,
                    zam_id: row.get(7)?,
                    dieta_meno: row.get(8)?,
                    dieta_priezvisko: row.get(9)?,
                    dieta_datum_narodenia: row.get(10)?,
                    organizacia_nazov: row.get(11)?,
                    obdobie_od: row.get(12)?,
                    obdobie_do: row.get(13)?,
                    clenstvo_6m: row.get(14)?,
                    trvaly_pobyt_sr: row.get(15)?,
                })
            },
        )
    }

    pub fn get_sport_doklady(&self, zam_id: i32, rok: i32) -> SqliteResult<Vec<SportDoklad>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], |row| {
            Ok(SportDoklad {
                id: row.get(0)?,
                suma: row.get(1)?,
                preplatene: row.get(2)?,
                datum: row.get(3)?,
                schvalene: row.get(4)?,
                poznamka: row.get(5)?,
                rok: row.get(6)?,
                zam_id: row.get(7)?,
                dieta_meno: row.get(8)?,
                dieta_priezvisko: row.get(9)?,
                dieta_datum_narodenia: row.get(10)?,
                organizacia_nazov: row.get(11)?,
                obdobie_od: row.get(12)?,
                obdobie_do: row.get(13)?,
                clenstvo_6m: row.get(14)?,
                trvaly_pobyt_sr: row.get(15)?,
            })
        })?;

        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_sport_roky(&self) -> SqliteResult<Vec<Rok>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM SportDoklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| Ok(Rok { rok: row.get(0)? }))?;
        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    /// Yearly report for Doklady - returns employees with preplatene > 0 for the given year
    pub fn get_yearly_doklady_report(&self, rok: i32) -> SqliteResult<Vec<ReportRow>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? \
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

    /// Yearly report for SportDoklady - returns employees with preplatene > 0 for the given year
    pub fn get_yearly_sport_report(&self, rok: i32) -> SqliteResult<Vec<ReportRow>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? \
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

    /// Monthly report for Doklady - filters by month extracted from Datum field
    pub fn get_monthly_doklady_report(&self, rok: i32, mesiac: i32) -> SqliteResult<Vec<ReportRow>> {
        let conn = self.conn.lock().unwrap();
        // Uses normalized Datum DATE column (ISO YYYY-MM-DD) for reliable month filtering.
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? \
            WHERE d.Datum IS NOT NULL AND (\
                CAST(strftime('%m', d.Datum) AS INTEGER) = ? OR \
                (REPLACE(TRIM(d.Datum), '/', '.') LIKE '%.%.%' AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1, INSTR(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1), '.') - 1) AS INTEGER) = ?)\
            ) \
            GROUP BY z.ID, z.Meno, z.Priezvisko \
            HAVING TotalPreplatene > 0 \
            ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE",
        )?;

        let rows = stmt.query_map(rusqlite::params![rok, mesiac, mesiac], |row| {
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

    /// Monthly report for SportDoklady - filters by month extracted from Datum field
    pub fn get_monthly_sport_report(&self, rok: i32, mesiac: i32) -> SqliteResult<Vec<ReportRow>> {
        let conn = self.conn.lock().unwrap();
        // Uses normalized Datum DATE column (ISO YYYY-MM-DD) for reliable month filtering.
        let mut stmt = conn.prepare(
            "SELECT \
                z.ID, z.Meno, z.Priezvisko, \
                COALESCE(SUM(d.Preplatene), 0) AS TotalPreplatene, \
                COUNT(d.ID) AS DokladyCount \
            FROM Zamestnanci z \
            INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? \
            WHERE d.Datum IS NOT NULL AND (\
                CAST(strftime('%m', d.Datum) AS INTEGER) = ? OR \
                (REPLACE(TRIM(d.Datum), '/', '.') LIKE '%.%.%' AND CAST(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1, INSTR(SUBSTR(REPLACE(TRIM(d.Datum), '/', '.'), INSTR(REPLACE(TRIM(d.Datum), '/', '.'), '.') + 1), '.') - 1) AS INTEGER) = ?)\
            ) \
            GROUP BY z.ID, z.Meno, z.Priezvisko \
            HAVING TotalPreplatene > 0 \
            ORDER BY z.Priezvisko COLLATE NOCASE, z.Meno COLLATE NOCASE",
        )?;

        let rows = stmt.query_map(rusqlite::params![rok, mesiac, mesiac], |row| {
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
