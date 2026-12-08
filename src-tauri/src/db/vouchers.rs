use super::*;

impl Database {
    pub fn add_doklad(
        &self,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        zam_id: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let poznamka = poznamka.trim();

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "Doklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            None,
        )?;

        tx.execute(
            "INSERT INTO Doklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                zam_id
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn update_doklad(
        &self,
        id: i32,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let poznamka = poznamka.trim();

        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;

        let zam_id: i32 =
            tx.query_row("SELECT ZAM_ID FROM Doklady WHERE ID=?", [id], |row| row.get(0))?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "Doklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            Some(id),
        )?;

        let affected = tx.execute(
            "UPDATE Doklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=? WHERE ID=?",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                id
            ],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_doklad(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 =
            tx.query_row("SELECT ZAM_ID FROM Doklady WHERE ID=?", [id], |row| row.get(0))?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let affected = tx.execute("DELETE FROM Doklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub(super) fn map_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<Doklad> {
        Ok(Doklad {
            id: row.get(0)?,
            suma: row.get(1)?,
            preplatene: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            datum: row
                .get::<_, Option<String>>(3)?
                .unwrap_or_else(|| "-".to_string()),
            schvalene: row
                .get::<_, Option<String>>(4)?
                .unwrap_or_else(|| "Čakajúce".to_string()),
            poznamka: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
            rok: row.get(6)?,
            zam_id: row.get(7)?,
        })
    }

    pub fn get_doklad(&self, id: i32) -> Result<Doklad, DbError> {
        let conn = self.lock_conn()?;
        let row = conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ID=?",
            [id],
            Self::map_doklad_row,
        )?;
        Ok(row)
    }

    pub fn get_doklady(&self, zam_id: i32, rok: i32) -> Result<Vec<Doklad>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID FROM Doklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], Self::map_doklad_row)?;
        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_roky(&self) -> Result<Vec<Rok>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM Doklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| Ok(Rok { rok: row.get(0)? }))?;
        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

}
