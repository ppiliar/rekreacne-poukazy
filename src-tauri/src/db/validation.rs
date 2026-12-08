use super::*;

impl Database {
    pub(super) fn is_leap_year(year: i32) -> bool {
        (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
    }

    pub(super) fn days_in_month(year: i32, month: u32) -> u32 {
        match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => {
                if Self::is_leap_year(year) {
                    29
                } else {
                    28
                }
            }
            _ => 0,
        }
    }

    pub(crate) fn normalize_date_to_iso(datum: &str) -> Option<String> {
        let mut value = datum.trim();
        if value.is_empty() || value == "-" {
            return None;
        }

        // Strip ISO datetime suffix (e.g. "2025-02-03T10:11:12").
        if let Some((date_part, _)) = value.split_once('T') {
            value = date_part.trim();
        }
        // Strip space-separated time suffix (e.g. "2025-2-3 08:00:00" or "5. 2. 2025 08:00:00")
        // without truncating Slovak spaced dates like "15. 03. 2025".
        if let Some((date_part, time_part)) = value.rsplit_once(' ') {
            if time_part.contains(':') {
                value = date_part.trim();
            }
        }

        let has_dot = value.contains('.');
        let has_slash = value.contains('/');
        let has_dash = value.contains('-');

        let sep = match (has_dot, has_slash, has_dash) {
            (true, false, false) => '.',
            (false, true, false) => '/',
            (false, false, true) => '-',
            _ => return None,
        };

        let parts: Vec<&str> = value.split(sep).map(str::trim).collect();
        if parts.len() != 3 {
            return None;
        }
        if parts
            .iter()
            .any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit()))
        {
            return None;
        }

        let (year, month, day) = if parts[0].len() == 4 && parts[1].len() <= 2 && parts[2].len() <= 2
        {
            // YYYY-M-D
            (
                parts[0].parse::<i32>().ok()?,
                parts[1].parse::<u32>().ok()?,
                parts[2].parse::<u32>().ok()?,
            )
        } else if parts[2].len() == 4 && parts[0].len() <= 2 && parts[1].len() <= 2 {
            // D.M.YYYY or D/M/YYYY
            (
                parts[2].parse::<i32>().ok()?,
                parts[1].parse::<u32>().ok()?,
                parts[0].parse::<u32>().ok()?,
            )
        } else {
            return None;
        };

        if (1900..=2100).contains(&year)
            && (1..=12).contains(&month)
            && day >= 1
            && day <= Self::days_in_month(year, month)
        {
            Some(format!("{year:04}-{month:02}-{day:02}"))
        } else {
            None
        }
    }

    pub(super) fn parse_iso_year_month(iso: &str) -> Option<(i32, i32)> {
        let mut parts = iso.split('-');
        let year = parts.next()?.parse::<i32>().ok()?;
        let month = parts.next()?.parse::<i32>().ok()?;
        Some((year, month))
    }

    pub(super) fn validate_optional_date(datum: &str, field_label: &str) -> Result<Option<String>, DbError> {
        let trimmed = datum.trim();
        if trimmed.is_empty() || trimmed == "-" {
            return Ok(None);
        }

        Self::normalize_date_to_iso(trimmed)
            .map(Some)
            .ok_or_else(|| DbError::Validation(format!("Neplatný dátum pre pole {field_label}.")))
    }

    pub(super) fn validate_voucher_datum(
        datum: &str,
        schvalene: &str,
        rok: i32,
    ) -> Result<Option<String>, DbError> {
        let normalized = Self::validate_optional_date(datum, "Dátum")?;
        if schvalene == "Schválené" {
            let Some(ref iso) = normalized else {
                return Err(DbError::Validation(
                    "Pri schválenom doklade je povinné vyplniť dátum.".to_string(),
                ));
            };
            if let Some((datum_year, _)) = Self::parse_iso_year_month(iso) {
                if datum_year != rok {
                    return Err(DbError::Validation(
                        "Rok dátumu sa musí zhodovať s vybraným rokom dokladu.".to_string(),
                    ));
                }
            }
        }
        Ok(normalized)
    }

    pub(super) fn validate_suma_cents(suma: f64) -> Result<i64, DbError> {
        if !suma.is_finite() || suma <= 0.0 || suma > 1_000_000_000.0 {
            return Err(DbError::Validation(
                "Suma musí byť kladné číslo najviac 1 000 000 000 €.".to_string(),
            ));
        }

        let cents = (suma * 100.0).round() as i64;
        if cents <= 0 {
            return Err(DbError::Validation(
                "Suma musí byť väčšia ako 0,00 €.".to_string(),
            ));
        }

        Ok(cents)
    }

    pub(super) fn cents_to_euros(cents: i64) -> f64 {
        (cents as f64) / 100.0
    }

    pub(super) fn euros_to_cents(value: f64) -> i64 {
        if !value.is_finite() {
            return 0;
        }
        (value * 100.0).round() as i64
    }

    pub(crate) fn compute_55_percent_cents(suma_cents: i64) -> i64 {
        (suma_cents * PREPLATENIE_RATE_PERCENT + 50) / 100
    }

    pub(crate) fn validate_uvazok_percent(value: f64) -> Result<f64, DbError> {
        if !value.is_finite() || value <= 0.0 || value > 100.0 {
            return Err(DbError::Validation(
                "Úväzok musí byť v rozsahu 0,01 % až 100 %.".to_string(),
            ));
        }
        let bps = (value * 100.0).round() as i64;
        if !(1..=10_000).contains(&bps) {
            return Err(DbError::Validation(
                "Úväzok musí byť v rozsahu 0,01 % až 100 %.".to_string(),
            ));
        }
        Ok((bps as f64) / 100.0)
    }

    pub(crate) fn annual_limit_cents_for_uvazok(uvazok_percent: f64) -> i64 {
        let safe = if uvazok_percent.is_finite() && uvazok_percent > 0.0 {
            uvazok_percent
        } else {
            100.0
        };
        let bps = ((safe * 100.0).round() as i64).clamp(1, 10_000);
        (MAX_PREPLATENIE_CENTS * bps + 9_999) / 10_000
    }

    pub(super) fn employee_annual_limit_cents(conn: &Connection, zam_id: i32) -> Result<i64, DbError> {
        let uvazok_percent: f64 = conn.query_row(
            "SELECT UvazokPercent FROM Zamestnanci WHERE ID = ?",
            [zam_id],
            |row| row.get(0),
        )?;
        Ok(Self::annual_limit_cents_for_uvazok(uvazok_percent))
    }

    pub(super) fn validate_schvalene(schvalene: &str) -> Result<&str, DbError> {
        let trimmed = schvalene.trim();
        match trimmed {
            "Schválené" | "Čakajúce" | "Zamietnuté" => Ok(trimmed),
            _ => Err(DbError::Validation("Neplatný stav schválenia.".to_string())),
        }
    }

    pub(super) fn validate_rok(rok: i32) -> Result<i32, DbError> {
        if (1900..=2100).contains(&rok) {
            Ok(rok)
        } else {
            Err(DbError::Validation(
                "Rok musí byť v rozsahu 1900 až 2100.".to_string(),
            ))
        }
    }

    pub(super) fn validate_mesiac(mesiac: i32) -> Result<i32, DbError> {
        if (1..=12).contains(&mesiac) {
            Ok(mesiac)
        } else {
            Err(DbError::Validation(
                "Mesiac musí byť v rozsahu 1 až 12.".to_string(),
            ))
        }
    }

    pub(super) fn validate_flag(value: i32, field_label: &str) -> Result<i32, DbError> {
        match value {
            0 | 1 => Ok(value),
            _ => Err(DbError::Validation(format!(
                "Neplatná hodnota poľa {field_label}."
            ))),
        }
    }

    pub(super) fn table_for_kind(kind: &str) -> Result<&'static str, DbError> {
        match kind.trim() {
            "doklady" => Ok("Doklady"),
            "sport" => Ok("SportDoklady"),
            _ => Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        }
    }

    pub(super) fn slovak_sort_key(input: &str) -> Vec<(u32, char)> {
        let chars: Vec<char> = input.trim().chars().flat_map(char::to_lowercase).collect();
        let mut key = Vec::with_capacity(chars.len());
        let mut i = 0;

        while i < chars.len() {
            let c = chars[i];
            let next = chars.get(i + 1).copied();

            // Slovak digraphs: ch, dz, dž
            if c == 'c' && next == Some('h') {
                key.push((116, 'c'));
                i += 2;
                continue;
            }
            if c == 'd' && next == Some('z') {
                key.push((109, 'd'));
                i += 2;
                continue;
            }
            if c == 'd' && next == Some('ž') {
                key.push((110, 'd'));
                i += 2;
                continue;
            }

            let weight = match c {
                'a' => 101,
                'á' => 102,
                'ä' => 103,
                'b' => 104,
                'c' => 105,
                'č' => 106,
                'd' => 107,
                'ď' => 108,
                'e' => 111,
                'é' => 112,
                'f' => 113,
                'g' => 114,
                'h' => 115,
                'i' => 117,
                'í' => 118,
                'j' => 119,
                'k' => 120,
                'l' => 121,
                'ĺ' => 122,
                'ľ' => 123,
                'm' => 124,
                'n' => 125,
                'ň' => 126,
                'o' => 127,
                'ó' => 128,
                'ô' => 129,
                'p' => 130,
                'q' => 131,
                'r' => 132,
                'ŕ' => 133,
                's' => 134,
                'š' => 135,
                't' => 136,
                'ť' => 137,
                'u' => 138,
                'ú' => 139,
                'v' => 140,
                'w' => 141,
                'x' => 142,
                'y' => 143,
                'ý' => 144,
                'z' => 145,
                'ž' => 146,
                ch if ch.is_ascii_digit() || ch.is_ascii_punctuation() || ch.is_whitespace() => {
                    ch as u32
                }
                other => 1000 + (other as u32),
            };
            key.push((weight, c));
            i += 1;
        }

        key
    }

    pub(crate) fn slovak_cmp(a: &str, b: &str) -> std::cmp::Ordering {
        Self::slovak_sort_key(a)
            .cmp(&Self::slovak_sort_key(b))
            .then_with(|| a.cmp(b))
    }

    pub(super) fn compute_reimbursement_cents(
        conn: &Connection,
        table: &str,
        zam_id: i32,
        rok: i32,
        suma_cents: i64,
        schvalene: &str,
        exclude_id: Option<i32>,
    ) -> Result<i64, DbError> {
        if schvalene == "Zamietnuté" {
            return Ok(0);
        }

        let requested_cents = Self::compute_55_percent_cents(suma_cents);
        if requested_cents <= 0 {
            return Ok(0);
        }

        let used_cents: i64 = match (table, exclude_id) {
            ("Doklady", Some(id)) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM Doklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené' AND ID<>?",
                rusqlite::params![zam_id, rok, id],
                |row| row.get(0),
            )?,
            ("Doklady", None) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM Doklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené'",
                rusqlite::params![zam_id, rok],
                |row| row.get(0),
            )?,
            ("SportDoklady", Some(id)) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené' AND ID<>?",
                rusqlite::params![zam_id, rok, id],
                |row| row.get(0),
            )?,
            ("SportDoklady", None) => conn.query_row(
                "SELECT COALESCE(SUM(CAST(ROUND(COALESCE(Preplatene, 0) * 100.0) AS INTEGER)), 0) \
                 FROM SportDoklady WHERE ZAM_ID=? AND Rok=? AND Schvalene='Schválené'",
                rusqlite::params![zam_id, rok],
                |row| row.get(0),
            )?,
            _ => return Err(DbError::Validation("Neplatný typ dokladu.".to_string())),
        };

        let annual_limit_cents = Self::employee_annual_limit_cents(conn, zam_id)?;
        let remaining_cents = (annual_limit_cents - used_cents).max(0);
        Ok(requested_cents.min(remaining_cents))
    }

    pub(super) fn employee_exists(
        conn: &Connection,
        meno: &str,
        priezvisko: &str,
        exclude_id: Option<i32>,
    ) -> SqliteResult<Option<bool>> {
        let target_meno = meno.to_lowercase();
        let target_priezvisko = priezvisko.to_lowercase();
        let mut stmt = conn.prepare("SELECT ID, Meno, Priezvisko, Archivovany FROM Zamestnanci")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let id: i32 = row.get(0)?;
            if exclude_id == Some(id) {
                continue;
            }
            let existing_meno: String = row.get(1)?;
            let existing_priezvisko: String = row.get(2)?;
            if existing_meno.trim().to_lowercase() == target_meno
                && existing_priezvisko.trim().to_lowercase() == target_priezvisko
            {
                let archivovany: i32 = row.get(3)?;
                return Ok(Some(archivovany != 0));
            }
        }
        Ok(None)
    }

    pub(super) fn ensure_employee_active(conn: &Connection, zam_id: i32) -> Result<(), DbError> {
        let archivovany: i32 = conn.query_row(
            "SELECT Archivovany FROM Zamestnanci WHERE ID = ?",
            [zam_id],
            |row| row.get(0),
        )?;
        if archivovany != 0 {
            return Err(DbError::Validation(ARCHIVED_EMPLOYEE_ERROR.to_string()));
        }
        Ok(())
    }

}
