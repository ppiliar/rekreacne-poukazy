use super::*;

impl Database {
    pub fn add_zamestnanec(
        &self,
        meno: &str,
        priezvisko: &str,
        uvazok_percent: Option<f64>,
    ) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation(
                "Meno a priezvisko sú povinné.".to_string(),
            ));
        }
        let uvazok = match uvazok_percent {
            Some(v) => Self::validate_uvazok_percent(v)?,
            None => 100.0,
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match Self::employee_exists(&tx, meno, priezvisko, None)? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        tx.execute(
            "INSERT INTO Zamestnanci (Meno, Priezvisko, UvazokPercent) VALUES (?, ?, ?)",
            rusqlite::params![meno, priezvisko, uvazok],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub(super) fn classify_rows_on_conn(
        conn: &Connection,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<(Vec<ImportPreviewRow>, ImportSummary), DbError> {
        let mut existing: HashMap<(String, String), bool> = HashMap::new();
        {
            let mut stmt =
                conn.prepare("SELECT Meno, Priezvisko, Archivovany FROM Zamestnanci")?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                let meno: String = row.get(0)?;
                let priezvisko: String = row.get(1)?;
                let archivovany: i32 = row.get(2)?;
                let key = (
                    meno.trim().to_lowercase(),
                    priezvisko.trim().to_lowercase(),
                );
                let is_archived = archivovany != 0;
                existing
                    .entry(key)
                    .and_modify(|prev_archived| {
                        // Prefer active status if both active and archived ever exist.
                        if !is_archived {
                            *prev_archived = false;
                        }
                    })
                    .or_insert(is_archived);
            }
        }

        let mut seen_in_file: HashSet<(String, String)> = HashSet::new();
        let mut preview_rows = Vec::with_capacity(raw_rows.len());
        let mut summary = ImportSummary::default();

        for candidate in raw_rows {
            let row_number = candidate.row_number;
            let meno = candidate.meno.trim().to_string();
            let priezvisko = candidate.priezvisko.trim().to_string();
            let (uvazok_percent, uvazok_valid) = match candidate.uvazok_percent {
                Ok(v) => (v, true),
                Err(()) => (0.0, false),
            };

            let (status, reason) = if meno.is_empty() && priezvisko.is_empty() {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Chýba meno a priezvisko".to_string()),
                )
            } else if meno.is_empty() {
                summary.invalid_count += 1;
                (ImportRowStatus::Invalid, Some("Chýba meno".to_string()))
            } else if priezvisko.is_empty() {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Chýba priezvisko".to_string()),
                )
            } else if !uvazok_valid {
                summary.invalid_count += 1;
                (
                    ImportRowStatus::Invalid,
                    Some("Neplatný úväzok (povolené 0,01 – 100 %)".to_string()),
                )
            } else {
                let key = (meno.to_lowercase(), priezvisko.to_lowercase());
                match existing.get(&key) {
                    Some(false) => {
                        summary.duplicate_active_count += 1;
                        (
                            ImportRowStatus::DuplicateActive,
                            Some("Už existuje medzi aktívnymi".to_string()),
                        )
                    }
                    Some(true) => {
                        summary.duplicate_archived_count += 1;
                        (
                            ImportRowStatus::DuplicateArchived,
                            Some("Existuje v archíve".to_string()),
                        )
                    }
                    None => {
                        if !seen_in_file.insert(key) {
                            summary.duplicate_in_file_count += 1;
                            (
                                ImportRowStatus::DuplicateInFile,
                                Some("Duplicitný riadok v súbore".to_string()),
                            )
                        } else {
                            summary.valid_count += 1;
                            (ImportRowStatus::Valid, None)
                        }
                    }
                }
            };

            preview_rows.push(ImportPreviewRow {
                row_number,
                meno,
                priezvisko,
                uvazok_percent,
                status,
                reason,
            });
        }

        Ok((preview_rows, summary))
    }

    pub fn classify_employee_import(
        &self,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<(Vec<ImportPreviewRow>, ImportSummary), DbError> {
        let conn = self.lock_conn()?;
        Self::classify_rows_on_conn(&conn, raw_rows)
    }

    pub fn import_zamestnanci(
        &self,
        raw_rows: Vec<ImportCandidateRow>,
    ) -> Result<ImportCommitResult, DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let (rows, summary) = Self::classify_rows_on_conn(&tx, raw_rows)?;

        let mut imported_count = 0usize;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO Zamestnanci (Meno, Priezvisko, UvazokPercent) VALUES (?, ?, ?)",
            )?;
            for row in rows {
                if row.status == ImportRowStatus::Valid {
                    stmt.execute(rusqlite::params![row.meno, row.priezvisko, row.uvazok_percent])?;
                    imported_count += 1;
                }
            }
        }

        tx.commit()?;
        Ok(ImportCommitResult {
            imported_count,
            skipped_duplicate_active: summary.duplicate_active_count,
            skipped_duplicate_archived: summary.duplicate_archived_count,
            skipped_duplicate_in_file: summary.duplicate_in_file_count,
            skipped_invalid: summary.invalid_count,
        })
    }

    pub fn edit_zamestnanec(
        &self,
        id: i32,
        meno: &str,
        priezvisko: &str,
        uvazok_percent: Option<f64>,
    ) -> Result<(), DbError> {
        let meno = meno.trim();
        let priezvisko = priezvisko.trim();
        if meno.is_empty() || priezvisko.is_empty() {
            return Err(DbError::Validation(
                "Meno a priezvisko sú povinné.".to_string(),
            ));
        }
        let validated_uvazok = match uvazok_percent {
            Some(v) => Some(Self::validate_uvazok_percent(v)?),
            None => None,
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match Self::employee_exists(&tx, meno, priezvisko, Some(id))? {
            Some(true) => return Err(DbError::ArchivedExists),
            Some(false) => return Err(DbError::AlreadyExists),
            None => {}
        }

        let affected = match validated_uvazok {
            Some(uvazok) => tx.execute(
                "UPDATE Zamestnanci SET Meno=?, Priezvisko=?, UvazokPercent=? WHERE ID=?",
                rusqlite::params![meno, priezvisko, uvazok, id],
            )?,
            None => tx.execute(
                "UPDATE Zamestnanci SET Meno=?, Priezvisko=? WHERE ID=?",
                rusqlite::params![meno, priezvisko, id],
            )?,
        };
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn archive_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let conn = self.lock_conn()?;
        let affected = conn.execute(
            "UPDATE Zamestnanci SET Archivovany = 1 WHERE ID = ?",
            rusqlite::params![id],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    pub fn restore_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let conn = self.lock_conn()?;
        let affected = conn.execute(
            "UPDATE Zamestnanci SET Archivovany = 0 WHERE ID = ?",
            rusqlite::params![id],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    pub fn remove_zamestnanec(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let exists: bool = tx
            .query_row("SELECT 1 FROM Zamestnanci WHERE ID=?", [id], |_| Ok(true))
            .map_err(DbError::from)
            .or_else(|err| match err {
                DbError::NotFound => Ok(false),
                other => Err(other),
            })?;
        if !exists {
            return Err(DbError::NotFound);
        }

        let voucher_count: i64 = tx.query_row(
            "SELECT (SELECT COUNT(*) FROM Doklady WHERE ZAM_ID = ?) + (SELECT COUNT(*) FROM SportDoklady WHERE ZAM_ID = ?)",
            rusqlite::params![id, id],
            |row| row.get(0),
        )?;
        if voucher_count > 0 {
            return Err(DbError::Validation(
                "Zamestnanec má priradené doklady a nedá sa odstrániť. Namiesto toho ho archivujte."
                    .to_string(),
            ));
        }

        let affected = tx.execute("DELETE FROM Zamestnanci WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub(super) fn current_local_year(conn: &Connection) -> SqliteResult<i32> {
        conn.query_row(
            "SELECT CAST(strftime('%Y', 'now', 'localtime') AS INTEGER)",
            [],
            |row| row.get(0),
        )
    }

    pub(super) fn map_zamestnanec_row(row: &rusqlite::Row<'_>) -> SqliteResult<Zamestnanec> {
        let rekre_cents: i64 = row.get(7)?;
        let sport_cents: i64 = row.get(8)?;
        Ok(Zamestnanec {
            id: row.get(0)?,
            meno: row.get(1)?,
            priezvisko: row.get(2)?,
            archivovany: row.get(3)?,
            uvazok_percent: row.get(4)?,
            doklady_count: row.get(5)?,
            doklady_count_rok: row.get(6)?,
            rekre_preplatene_rok: Self::cents_to_euros(rekre_cents),
            sport_preplatene_rok: Self::cents_to_euros(sport_cents),
            cakajuce_count: row.get(9)?,
        })
    }

    pub fn get_zamestnanec(&self, id: i32) -> Result<Zamestnanec, DbError> {
        let conn = self.lock_conn()?;
        let target_rok = Self::current_local_year(&conn)?;
        let row = conn.query_row(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany, z.UvazokPercent,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1) AS DokladyCountRok,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(d.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Schválené') AS RekreCents,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(s.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Schválené') AS SportCents,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Čakajúce') +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Čakajúce') AS CakajuceCount
             FROM Zamestnanci z WHERE z.ID=?2",
            rusqlite::params![target_rok, id],
            Self::map_zamestnanec_row,
        )?;
        Ok(row)
    }

    pub fn get_zamestnanci(&self, rok: Option<i32>) -> Result<Vec<Zamestnanec>, DbError> {
        let conn = self.lock_conn()?;
        let target_rok = match rok {
            Some(y) => Self::validate_rok(y)?,
            None => Self::current_local_year(&conn)?,
        };
        let mut stmt = conn.prepare(
            "SELECT z.ID, z.Meno, z.Priezvisko, z.Archivovany, z.UvazokPercent,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID) AS DokladyCount,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1) +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1) AS DokladyCountRok,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(d.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Schválené') AS RekreCents,
                    (SELECT COALESCE(SUM(CAST(ROUND(COALESCE(s.Preplatene, 0) * 100.0) AS INTEGER)), 0)
                     FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Schválené') AS SportCents,
                    (SELECT COUNT(*) FROM Doklady d WHERE d.ZAM_ID = z.ID AND d.Rok = ?1 AND d.Schvalene = 'Čakajúce') +
                    (SELECT COUNT(*) FROM SportDoklady s WHERE s.ZAM_ID = z.ID AND s.Rok = ?1 AND s.Schvalene = 'Čakajúce') AS CakajuceCount
             FROM Zamestnanci z",
        )?;

        let zamestnanci = stmt.query_map([target_rok], Self::map_zamestnanec_row)?;
        let result = zamestnanci.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

}
