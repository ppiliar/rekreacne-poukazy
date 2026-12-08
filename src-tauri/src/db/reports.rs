use super::*;

impl Database {
    pub(super) fn compute_year_recalculation(
        conn: &Connection,
        table: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<(RecalcPreview, Vec<(i32, i64)>), DbError> {
        let select_sql = match table {
            "Doklady" => {
                "SELECT ID, Suma, Preplatene, Datum, Schvalene FROM Doklady WHERE ZAM_ID = ? AND Rok = ?"
            }
            "SportDoklady" => {
                "SELECT ID, Suma, Preplatene, Datum, Schvalene FROM SportDoklady WHERE ZAM_ID = ? AND Rok = ?"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        struct RowData {
            id: i32,
            suma_cents: i64,
            current_cents: i64,
            sort_datum: String,
            schvalene: String,
        }

        let mut stmt = conn.prepare(select_sql)?;
        let mut rows_vec = Vec::new();
        let mut rows = stmt.query(rusqlite::params![zam_id, rok])?;
        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            let suma: f64 = row.get(1)?;
            let preplatene: f64 = row.get::<_, Option<f64>>(2)?.unwrap_or(0.0);
            let datum: Option<String> = row.get(3)?;
            let schvalene: String = row
                .get::<_, Option<String>>(4)?
                .unwrap_or_else(|| "Čakajúce".to_string());

            let sort_datum = datum
                .as_deref()
                .and_then(Self::normalize_date_to_iso)
                .unwrap_or_else(|| "9999-12-31".to_string());

            rows_vec.push(RowData {
                id,
                suma_cents: Self::euros_to_cents(suma).max(0),
                current_cents: Self::euros_to_cents(preplatene).max(0),
                sort_datum,
                schvalene,
            });
        }

        rows_vec.sort_by(|a, b| a.sort_datum.cmp(&b.sort_datum).then_with(|| a.id.cmp(&b.id)));

        let annual_limit_cents = Self::employee_annual_limit_cents(conn, zam_id)?;

        let mut used_approved_cents: i64 = 0;
        let mut current_total_cents: i64 = 0;
        let mut recalculated_total_cents: i64 = 0;
        let mut affected_approved: i64 = 0;
        let mut updates: Vec<(i32, i64)> = Vec::new();

        for row in &rows_vec {
            if row.schvalene != "Schválené" {
                continue;
            }
            let requested_cents = Self::compute_55_percent_cents(row.suma_cents);
            let remaining_cents = (annual_limit_cents - used_approved_cents).max(0);
            let new_cents = requested_cents.min(remaining_cents);

            used_approved_cents += new_cents;
            current_total_cents += row.current_cents;
            recalculated_total_cents += new_cents;

            if new_cents != row.current_cents {
                affected_approved += 1;
                updates.push((row.id, new_cents));
            }
        }

        let remaining_after_approved = (annual_limit_cents - used_approved_cents).max(0);
        for row in &rows_vec {
            if row.schvalene == "Čakajúce" {
                let requested_cents = Self::compute_55_percent_cents(row.suma_cents);
                let new_cents = requested_cents.min(remaining_after_approved);
                if new_cents != row.current_cents {
                    updates.push((row.id, new_cents));
                }
            } else if row.schvalene == "Zamietnuté" && row.current_cents != 0 {
                updates.push((row.id, 0));
            }
        }

        let preview = RecalcPreview {
            affected_count: affected_approved,
            current_total: Self::cents_to_euros(current_total_cents),
            recalculated_total: Self::cents_to_euros(recalculated_total_cents),
        };
        Ok((preview, updates))
    }

    pub fn preview_recalculate_year(
        &self,
        kind: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<RecalcPreview, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        let (preview, _) = Self::compute_year_recalculation(&conn, table, zam_id, rok)?;
        Ok(preview)
    }

    pub fn recalculate_year_vouchers(
        &self,
        kind: &str,
        zam_id: i32,
        rok: i32,
    ) -> Result<i64, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let update_sql = match table {
            "Doklady" => "UPDATE Doklady SET Preplatene = ? WHERE ID = ?",
            "SportDoklady" => "UPDATE SportDoklady SET Preplatene = ? WHERE ID = ?",
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let (_, updates) = Self::compute_year_recalculation(&tx, table, zam_id, rok)?;
        let mut updated_count: i64 = 0;
        for (id, new_cents) in updates {
            let affected = tx.execute(
                update_sql,
                rusqlite::params![Self::cents_to_euros(new_cents), id],
            )?;
            updated_count += affected as i64;
        }
        tx.commit()?;
        Ok(updated_count)
    }

    pub(super) fn aggregate_report(
        conn: &Connection,
        table: &str,
        rok: i32,
        mesiac: Option<i32>,
    ) -> Result<Vec<ReportRow>, DbError> {
        let sql = match table {
            "Doklady" => {
                "SELECT z.ID, z.Meno, z.Priezvisko, d.Preplatene, d.Datum
                 FROM Zamestnanci z
                 INNER JOIN Doklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené'"
            }
            "SportDoklady" => {
                "SELECT z.ID, z.Meno, z.Priezvisko, d.Preplatene, d.Datum
                 FROM Zamestnanci z
                 INNER JOIN SportDoklady d ON d.ZAM_ID = z.ID AND d.Rok = ? AND d.Schvalene = 'Schválené'"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let mut stmt = conn.prepare(sql)?;
        let mut rows = stmt.query([rok])?;
        let mut acc: HashMap<i32, (String, String, i64, i32)> = HashMap::new();

        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            let meno: String = row.get(1)?;
            let priezvisko: String = row.get(2)?;
            let preplatene: f64 = row.get::<_, Option<f64>>(3)?.unwrap_or(0.0);
            let datum: Option<String> = row.get(4)?;

            if let Some(target_month) = mesiac {
                let matches_month = datum
                    .as_deref()
                    .and_then(Self::normalize_date_to_iso)
                    .and_then(|iso| Self::parse_iso_year_month(&iso))
                    .is_some_and(|(y, m)| y == rok && m == target_month);
                if !matches_month {
                    continue;
                }
            }

            let cents = Self::euros_to_cents(preplatene);
            let entry = acc
                .entry(id)
                .or_insert_with(|| (meno, priezvisko, 0, 0));
            entry.2 += cents;
            entry.3 += 1;
        }

        let mut result: Vec<ReportRow> = acc
            .into_iter()
            .filter(|(_, (_, _, total_cents, _))| *total_cents > 0)
            .map(|(id, (meno, priezvisko, total_cents, doklady_count))| ReportRow {
                id,
                meno,
                priezvisko,
                total_preplatene: Self::cents_to_euros(total_cents),
                doklady_count,
            })
            .collect();

        result.sort_by(|a, b| {
            Self::slovak_cmp(&a.priezvisko, &b.priezvisko)
                .then_with(|| Self::slovak_cmp(&a.meno, &b.meno))
                .then_with(|| a.id.cmp(&b.id))
        });

        Ok(result)
    }

    /// Yearly report for Doklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_doklady_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "Doklady", rok, None)
    }

    /// Yearly report for SportDoklady - returns employees with approved preplatene > 0 for the given year
    pub fn get_yearly_sport_report(&self, rok: i32) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "SportDoklady", rok, None)
    }

    /// Monthly report for Doklady - filters by approved status and year/month parsed from Datum
    pub fn get_monthly_doklady_report(
        &self,
        rok: i32,
        mesiac: i32,
    ) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "Doklady", rok, Some(mesiac))
    }

    /// Monthly report for SportDoklady - filters by approved status and year/month parsed from Datum
    pub fn get_monthly_sport_report(
        &self,
        rok: i32,
        mesiac: i32,
    ) -> Result<Vec<ReportRow>, DbError> {
        let rok = Self::validate_rok(rok)?;
        let mesiac = Self::validate_mesiac(mesiac)?;
        let conn = self.lock_conn()?;
        Self::aggregate_report(&conn, "SportDoklady", rok, Some(mesiac))
    }

    /// Counts approved vouchers with Preplatene > 0 in `rok` whose Datum is missing
    /// or whose parsed year does not match `rok` (and are therefore excluded from monthly reports).
    pub fn get_monthly_report_excluded_count(&self, kind: &str, rok: i32) -> Result<i64, DbError> {
        let table = Self::table_for_kind(kind)?;
        let rok = Self::validate_rok(rok)?;
        let sql = match table {
            "Doklady" => {
                "SELECT Preplatene, Datum FROM Doklady WHERE Rok = ? AND Schvalene = 'Schválené'"
            }
            "SportDoklady" => {
                "SELECT Preplatene, Datum FROM SportDoklady WHERE Rok = ? AND Schvalene = 'Schválené'"
            }
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(sql)?;
        let mut rows = stmt.query([rok])?;
        let mut excluded: i64 = 0;

        while let Some(row) = rows.next()? {
            let preplatene: f64 = row.get::<_, Option<f64>>(0)?.unwrap_or(0.0);
            if Self::euros_to_cents(preplatene) <= 0 {
                continue;
            }
            let datum: Option<String> = row.get(1)?;
            let has_matching_year = datum
                .as_deref()
                .and_then(Self::normalize_date_to_iso)
                .and_then(|iso| Self::parse_iso_year_month(&iso))
                .is_some_and(|(y, _)| y == rok);
            if !has_matching_year {
                excluded += 1;
            }
        }

        Ok(excluded)
    }
}
