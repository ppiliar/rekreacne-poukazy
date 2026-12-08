use super::*;

impl Database {
    #[allow(clippy::too_many_arguments)]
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
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Členstvo 6 mesiacov")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "Trvalý pobyt v SR")?;

        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "Dátum narodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "Obdobie od")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "Obdobie do")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation(
                    "Obdobie od nesmie byť neskôr ako obdobie do.".to_string(),
                ));
            }
        }

        let poznamka = poznamka.trim();
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::ensure_employee_active(&tx, zam_id)?;
        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "SportDoklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            None,
        )?;

        tx.execute(
            "INSERT INTO SportDoklady (Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                zam_id,
                dieta_meno.trim(),
                dieta_priezvisko.trim(),
                normalized_dob.unwrap_or_default(),
                organizacia_nazov.trim(),
                normalized_od.unwrap_or_default(),
                normalized_do.unwrap_or_default(),
                clenstvo_6m,
                trvaly_pobyt_sr
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_sport_doklad(
        &self,
        id: i32,
        suma: f64,
        datum: &str,
        schvalene: &str,
        poznamka: &str,
        rok: i32,
        dieta_meno: &str,
        dieta_priezvisko: &str,
        dieta_datum_narodenia: &str,
        organizacia_nazov: &str,
        obdobie_od: &str,
        obdobie_do: &str,
        clenstvo_6m: i32,
        trvaly_pobyt_sr: i32,
    ) -> Result<(), DbError> {
        let suma_cents = Self::validate_suma_cents(suma)?;
        let rok = Self::validate_rok(rok)?;
        let schvalene = Self::validate_schvalene(schvalene)?;
        let clenstvo_6m = Self::validate_flag(clenstvo_6m, "Členstvo 6 mesiacov")?;
        let trvaly_pobyt_sr = Self::validate_flag(trvaly_pobyt_sr, "Trvalý pobyt v SR")?;

        let normalized_datum = Self::validate_voucher_datum(datum, schvalene, rok)?;
        let normalized_dob = Self::validate_optional_date(dieta_datum_narodenia, "Dátum narodenia")?;
        let normalized_od = Self::validate_optional_date(obdobie_od, "Obdobie od")?;
        let normalized_do = Self::validate_optional_date(obdobie_do, "Obdobie do")?;

        if let (Some(od), Some(do_)) = (&normalized_od, &normalized_do) {
            if od > do_ {
                return Err(DbError::Validation(
                    "Obdobie od nesmie byť neskôr ako obdobie do.".to_string(),
                ));
            }
        }

        let poznamka = poznamka.trim();
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 = tx.query_row(
            "SELECT ZAM_ID FROM SportDoklady WHERE ID=?",
            [id],
            |row| row.get(0),
        )?;
        Self::ensure_employee_active(&tx, zam_id)?;
        let preplatene_cents = Self::compute_reimbursement_cents(
            &tx,
            "SportDoklady",
            zam_id,
            rok,
            suma_cents,
            schvalene,
            Some(id),
        )?;

        let affected = tx.execute(
            "UPDATE SportDoklady SET Suma=?, Preplatene=?, Datum=?, Schvalene=?, Poznamka=?, Rok=?, DietaMeno=?, DietaPriezvisko=?, DietaDatumNarodenia=?, OrganizaciaNazov=?, ObdobieOd=?, ObdobieDo=?, Clenstvo6M=?, TrvalyPobytSR=? WHERE ID=?",
            rusqlite::params![
                Self::cents_to_euros(suma_cents),
                Self::cents_to_euros(preplatene_cents),
                normalized_datum,
                schvalene,
                poznamka,
                rok,
                dieta_meno.trim(),
                dieta_priezvisko.trim(),
                normalized_dob.unwrap_or_default(),
                organizacia_nazov.trim(),
                normalized_od.unwrap_or_default(),
                normalized_do.unwrap_or_default(),
                clenstvo_6m,
                trvaly_pobyt_sr,
                id
            ],
        )?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub fn remove_sport_doklad(&self, id: i32) -> Result<(), DbError> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let zam_id: i32 = tx.query_row(
            "SELECT ZAM_ID FROM SportDoklady WHERE ID=?",
            [id],
            |row| row.get(0),
        )?;
        Self::ensure_employee_active(&tx, zam_id)?;

        let affected = tx.execute("DELETE FROM SportDoklady WHERE ID=?", rusqlite::params![id])?;
        if affected == 0 {
            return Err(DbError::NotFound);
        }
        tx.commit()?;
        Ok(())
    }

    pub(super) fn map_sport_doklad_row(row: &rusqlite::Row<'_>) -> SqliteResult<SportDoklad> {
        Ok(SportDoklad {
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
            dieta_meno: row.get::<_, Option<String>>(8)?.unwrap_or_default(),
            dieta_priezvisko: row.get::<_, Option<String>>(9)?.unwrap_or_default(),
            dieta_datum_narodenia: row.get::<_, Option<String>>(10)?.unwrap_or_default(),
            organizacia_nazov: row.get::<_, Option<String>>(11)?.unwrap_or_default(),
            obdobie_od: row.get::<_, Option<String>>(12)?.unwrap_or_default(),
            obdobie_do: row.get::<_, Option<String>>(13)?.unwrap_or_default(),
            clenstvo_6m: row.get(14)?,
            trvaly_pobyt_sr: row.get(15)?,
        })
    }

    pub fn get_sport_doklad(&self, id: i32) -> Result<SportDoklad, DbError> {
        let conn = self.lock_conn()?;
        let row = conn.query_row(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ID=?",
            [id],
            Self::map_sport_doklad_row,
        )?;
        Ok(row)
    }

    pub fn get_sport_doklady(&self, zam_id: i32, rok: i32) -> Result<Vec<SportDoklad>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT ID, Suma, Preplatene, Datum, Schvalene, Poznamka, Rok, ZAM_ID, DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, ObdobieOd, ObdobieDo, Clenstvo6M, TrvalyPobytSR FROM SportDoklady WHERE ZAM_ID=? AND Rok=?",
        )?;

        let doklady = stmt.query_map([zam_id, rok], Self::map_sport_doklad_row)?;
        let result = doklady.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_sport_roky(&self) -> Result<Vec<Rok>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare("SELECT DISTINCT Rok FROM SportDoklady ORDER BY Rok DESC")?;

        let roky = stmt.query_map([], |row| Ok(Rok { rok: row.get(0)? }))?;
        let result = roky.collect::<Result<Vec<_>, _>>()?;
        Ok(result)
    }

    pub fn get_sport_child_profiles(&self, zam_id: i32) -> Result<Vec<SportChildProfile>, DbError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT DietaMeno, DietaPriezvisko, DietaDatumNarodenia, OrganizaciaNazov, Clenstvo6M, TrvalyPobytSR
             FROM SportDoklady
             WHERE ZAM_ID = ?
             ORDER BY ID DESC",
        )?;

        let mut seen: HashSet<(String, String, String, String)> = HashSet::new();
        let mut profiles = Vec::new();
        let mut rows = stmt.query([zam_id])?;
        while let Some(row) = rows.next()? {
            let dieta_meno = row
                .get::<_, Option<String>>(0)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let dieta_priezvisko = row
                .get::<_, Option<String>>(1)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let dieta_datum_narodenia = row
                .get::<_, Option<String>>(2)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let organizacia_nazov = row
                .get::<_, Option<String>>(3)?
                .unwrap_or_default()
                .trim()
                .to_string();
            let clenstvo_6m: i32 = row.get(4)?;
            let trvaly_pobyt_sr: i32 = row.get(5)?;

            if dieta_meno.is_empty() && dieta_priezvisko.is_empty() && organizacia_nazov.is_empty()
            {
                continue;
            }

            let dedup_key = (
                dieta_meno.to_lowercase(),
                dieta_priezvisko.to_lowercase(),
                dieta_datum_narodenia.clone(),
                organizacia_nazov.to_lowercase(),
            );
            if seen.insert(dedup_key) {
                profiles.push(SportChildProfile {
                    dieta_meno,
                    dieta_priezvisko,
                    dieta_datum_narodenia,
                    organizacia_nazov,
                    clenstvo_6m,
                    trvaly_pobyt_sr,
                });
            }
        }

        Ok(profiles)
    }

}
