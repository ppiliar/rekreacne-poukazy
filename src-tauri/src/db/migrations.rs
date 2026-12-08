use super::*;

impl Database {
    pub(super) fn run_migrations(conn: &mut Connection) -> Result<(), DbError> {
        let migrations = Self::schema_migrations();
        migrations.to_latest(conn).map_err(|e| {
            log::error!("Schema migration failed: {e}");
            DbError::Migration(
                "Nepodarilo sa aktualizovať štruktúru databázy. Skontrolujte denník podpory."
                    .to_string(),
            )
        })?;

        Ok(())
    }

    pub(super) fn schema_migrations() -> Migrations<'static> {
        const MIGRATIONS: &[M<'static>] = &[
            M::up(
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
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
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
                    FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE RESTRICT
                );",
            ),
            M::up(
                "ALTER TABLE Zamestnanci ADD COLUMN Archivovany INTEGER NOT NULL DEFAULT 0;
                 CREATE INDEX IF NOT EXISTS idx_doklady_zam_rok ON Doklady(ZAM_ID, Rok);
                 CREATE INDEX IF NOT EXISTS idx_sport_doklady_zam_rok ON SportDoklady(ZAM_ID, Rok);",
            ),
            M::up(
                "CREATE TABLE Doklady_new (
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
                INSERT INTO Doklady_new (ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID)
                SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady;
                DROP TABLE Doklady;
                ALTER TABLE Doklady_new RENAME TO Doklady;
                CREATE INDEX IF NOT EXISTS idx_doklady_zam_rok ON Doklady(ZAM_ID, Rok);
                CREATE INDEX IF NOT EXISTS idx_doklady_rok ON Doklady(Rok);

                CREATE TABLE SportDoklady_new (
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
                INSERT INTO SportDoklady_new (
                    ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID,
                    DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov,
                    ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR
                )
                SELECT
                    ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID,
                    DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov,
                    ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR
                FROM SportDoklady;
                DROP TABLE SportDoklady;
                ALTER TABLE SportDoklady_new RENAME TO SportDoklady;
                CREATE INDEX IF NOT EXISTS idx_sport_doklady_zam_rok ON SportDoklady(ZAM_ID, Rok);
                CREATE INDEX IF NOT EXISTS idx_sport_doklady_rok ON SportDoklady(Rok);",
            ),
            M::up("ALTER TABLE Zamestnanci ADD COLUMN UvazokPercent REAL NOT NULL DEFAULT 100.0;"),
        ];
        Migrations::from_slice(MIGRATIONS)
    }

}
