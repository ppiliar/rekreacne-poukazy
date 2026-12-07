use calamine::{Data, Reader, open_workbook_auto};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const MAX_IMPORT_FILE_BYTES: u64 = 10 * 1024 * 1024;
pub const MAX_IMPORT_DATA_ROWS: usize = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ImportRowStatus {
    Valid,
    DuplicateActive,
    DuplicateArchived,
    DuplicateInFile,
    Invalid,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewRow {
    pub row_number: usize,
    pub meno: String,
    pub priezvisko: String,
    pub uvazok_percent: f64,
    pub status: ImportRowStatus,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub valid_count: usize,
    pub duplicate_active_count: usize,
    pub duplicate_archived_count: usize,
    pub duplicate_in_file_count: usize,
    pub invalid_count: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFilePreview {
    pub file_name: String,
    pub sheet_names: Vec<String>,
    pub selected_sheet: String,
    pub headers: Vec<String>,
    pub detected_meno_col: Option<usize>,
    pub detected_priezvisko_col: Option<usize>,
    pub detected_uvazok_col: Option<usize>,
    pub has_header_row: bool,
    pub total_rows: usize,
    pub rows: Vec<ImportPreviewRow>,
    pub summary: ImportSummary,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCommitResult {
    pub imported_count: usize,
    pub skipped_duplicate_active: usize,
    pub skipped_duplicate_archived: usize,
    pub skipped_duplicate_in_file: usize,
    pub skipped_invalid: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportReportRow {
    pub meno: String,
    pub priezvisko: String,
    pub preplatene: f64,
}

#[derive(Debug, Clone)]
pub struct ParsedSheet {
    pub file_name: String,
    pub sheet_names: Vec<String>,
    pub selected_sheet: String,
    /// Non-empty rows as (1-based original row number, cell values).
    pub raw_rows: Vec<(usize, Vec<String>)>,
    pub max_cols: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ImportCandidateRow {
    pub row_number: usize,
    pub meno: String,
    pub priezvisko: String,
    pub uvazok_percent: Result<f64, ()>,
}

#[derive(Debug, Clone)]
pub struct ExtractedImport {
    pub file_name: String,
    pub sheet_names: Vec<String>,
    pub selected_sheet: String,
    pub headers: Vec<String>,
    pub detected_meno_col: Option<usize>,
    pub detected_priezvisko_col: Option<usize>,
    pub detected_uvazok_col: Option<usize>,
    pub has_header_row: bool,
    pub rows: Vec<ImportCandidateRow>,
}

/// Standard Windows-1250 (Central European / Slovak) decoding table for bytes 0x80..=0xFF.
const WINDOWS_1250_HIGH: [char; 128] = [
    '\u{20AC}', '\u{FFFD}', '\u{201A}', '\u{FFFD}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}',
    '\u{FFFD}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{015A}', '\u{0164}', '\u{017D}', '\u{0179}',
    '\u{FFFD}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}',
    '\u{FFFD}', '\u{2122}', '\u{0161}', '\u{203A}', '\u{015B}', '\u{0165}', '\u{017E}', '\u{017A}',
    '\u{00A0}', '\u{02C7}', '\u{02D8}', '\u{0141}', '\u{00A4}', '\u{0104}', '\u{00A6}', '\u{00A7}',
    '\u{00A8}', '\u{00A9}', '\u{015E}', '\u{00AB}', '\u{00AC}', '\u{00AD}', '\u{00AE}', '\u{017B}',
    '\u{00B0}', '\u{00B1}', '\u{02DB}', '\u{0142}', '\u{00B4}', '\u{00B5}', '\u{00B6}', '\u{00B7}',
    '\u{00B8}', '\u{0105}', '\u{015F}', '\u{00BB}', '\u{013D}', '\u{02DD}', '\u{013E}', '\u{017C}',
    '\u{0154}', '\u{00C1}', '\u{00C2}', '\u{0102}', '\u{00C4}', '\u{0139}', '\u{0106}', '\u{00C7}',
    '\u{010C}', '\u{00C9}', '\u{0118}', '\u{00CB}', '\u{011A}', '\u{00CD}', '\u{00CE}', '\u{010E}',
    '\u{0110}', '\u{0143}', '\u{0147}', '\u{00D3}', '\u{00D4}', '\u{0150}', '\u{00D6}', '\u{00D7}',
    '\u{0158}', '\u{016E}', '\u{00DA}', '\u{0170}', '\u{00DC}', '\u{00DD}', '\u{0162}', '\u{00DF}',
    '\u{0155}', '\u{00E1}', '\u{00E2}', '\u{0103}', '\u{00E4}', '\u{013A}', '\u{0107}', '\u{00E7}',
    '\u{010D}', '\u{00E9}', '\u{0119}', '\u{00EB}', '\u{011B}', '\u{00ED}', '\u{00EE}', '\u{010F}',
    '\u{0111}', '\u{0144}', '\u{0148}', '\u{00F3}', '\u{00F4}', '\u{0151}', '\u{00F6}', '\u{00F7}',
    '\u{0159}', '\u{016F}', '\u{00FA}', '\u{0171}', '\u{00FC}', '\u{00FD}', '\u{0163}', '\u{02D9}',
];

pub fn decode_csv_bytes(raw: &[u8]) -> String {
    let without_bom = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(raw);
    if let Ok(utf8) = std::str::from_utf8(without_bom) {
        return utf8.to_string();
    }

    let mut out = String::with_capacity(without_bom.len());
    for &b in without_bom {
        if b < 0x80 {
            out.push(b as char);
        } else {
            out.push(WINDOWS_1250_HIGH[(b - 0x80) as usize]);
        }
    }
    out
}

fn detect_csv_delimiter(content: &str) -> char {
    let mut semicolon_count = 0usize;
    let mut comma_count = 0usize;
    let mut tab_count = 0usize;

    for line in content.lines().filter(|l| !l.trim().is_empty()).take(10) {
        let mut in_quotes = false;
        let mut chars = line.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '"' {
                if in_quotes && chars.peek() == Some(&'"') {
                    chars.next();
                } else {
                    in_quotes = !in_quotes;
                }
            } else if !in_quotes {
                match c {
                    ';' => semicolon_count += 1,
                    ',' => comma_count += 1,
                    '\t' => tab_count += 1,
                    _ => {}
                }
            }
        }
    }

    if semicolon_count >= comma_count && semicolon_count >= tab_count {
        ';'
    } else if comma_count >= tab_count {
        ','
    } else {
        '\t'
    }
}

pub fn parse_csv_rows(content: &str) -> Vec<(usize, Vec<String>)> {
    let delimiter = detect_csv_delimiter(content);
    let mut rows: Vec<(usize, Vec<String>)> = Vec::new();
    let mut current_row: Vec<String> = Vec::new();
    let mut current_field = String::new();
    let mut in_quotes = false;
    let mut row_number = 1usize;
    let mut row_start_line = 1usize;

    let mut chars = content.chars().peekable();
    while let Some(c) = chars.next() {
        if in_quotes {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    current_field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                if c == '\n' {
                    row_number += 1;
                }
                current_field.push(c);
            }
        } else if c == '"' && current_field.trim().is_empty() {
            current_field.clear();
            in_quotes = true;
        } else if c == delimiter {
            current_row.push(current_field.trim().to_string());
            current_field.clear();
        } else if c == '\r' || c == '\n' {
            if c == '\r' && chars.peek() == Some(&'\n') {
                chars.next();
            }
            current_row.push(current_field.trim().to_string());
            current_field.clear();
            if current_row.iter().any(|cell| !cell.is_empty()) {
                rows.push((row_start_line, std::mem::take(&mut current_row)));
            } else {
                current_row.clear();
            }
            row_number += 1;
            row_start_line = row_number;
        } else {
            current_field.push(c);
        }
    }

    if !current_field.is_empty() || !current_row.is_empty() {
        current_row.push(current_field.trim().to_string());
        if current_row.iter().any(|cell| !cell.is_empty()) {
            rows.push((row_start_line, current_row));
        }
    }

    rows
}

fn cell_to_string(cell: &Data) -> String {
    match cell {
        Data::Empty | Data::Error(_) => String::new(),
        Data::String(s) => s.trim().to_string(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) => {
            if f.is_finite() && f.fract() == 0.0 && f.abs() < 1e15 {
                format!("{}", *f as i64)
            } else {
                f.to_string()
            }
        }
        Data::Bool(b) => b.to_string(),
        other => other.to_string().trim().to_string(),
    }
}

fn strip_diacritics_lower(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_space = true;
    for ch in input.trim().chars().flat_map(char::to_lowercase) {
        let mapped = match ch {
            'á' | 'ä' | 'à' | 'â' | 'ă' | 'ą' => 'a',
            'č' | 'ć' | 'ç' => 'c',
            'ď' | 'đ' => 'd',
            'é' | 'ě' | 'ë' | 'è' | 'ê' | 'ę' => 'e',
            'í' | 'î' | 'ï' | 'ì' => 'i',
            'ĺ' | 'ľ' | 'ł' => 'l',
            'ň' | 'ń' | 'ñ' => 'n',
            'ó' | 'ô' | 'ö' | 'ő' | 'ò' => 'o',
            'ŕ' | 'ř' => 'r',
            'š' | 'ś' | 'ş' => 's',
            'ť' | 'ţ' => 't',
            'ú' | 'ů' | 'ü' | 'ű' | 'ù' | 'û' => 'u',
            'ý' | 'ÿ' => 'y',
            'ž' | 'ź' | 'ż' => 'z',
            '_' | '-' | '/' => ' ',
            other => other,
        };
        if mapped.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(mapped);
            prev_space = false;
        }
    }
    out.trim().to_string()
}

fn is_meno_header(normalized: &str) -> bool {
    matches!(
        normalized,
        "meno" | "krstne meno" | "krstnemeno" | "first name" | "firstname"
    )
}

fn is_priezvisko_header(normalized: &str) -> bool {
    matches!(
        normalized,
        "priezvisko" | "last name" | "lastname" | "surname"
    )
}

fn is_uvazok_header(normalized: &str) -> bool {
    matches!(
        normalized,
        "uvazok" | "uvazok (%)" | "uvazok %" | "workload" | "fte"
    )
}

fn parse_uvazok_cell(raw: &str) -> Result<f64, ()> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(100.0);
    }
    let numeric = trimmed.strip_suffix('%').unwrap_or(trimmed).trim();
    if numeric.is_empty() {
        return Err(());
    }
    let normalized = numeric.replace(',', ".");
    let parsed = normalized.parse::<f64>().map_err(|_| ())?;
    crate::db::Database::validate_uvazok_percent(parsed).map_err(|_| ())
}

fn detect_columns_from_first_row(
    raw_rows: &[(usize, Vec<String>)],
    max_cols: usize,
) -> (bool, Option<usize>, Option<usize>, Option<usize>) {
    let Some((_, first_row)) = raw_rows.first() else {
        return (false, None, None, None);
    };

    let mut meno_col: Option<usize> = None;
    let mut priezvisko_col: Option<usize> = None;
    let mut uvazok_col: Option<usize> = None;

    for (idx, cell) in first_row.iter().enumerate() {
        let norm = strip_diacritics_lower(cell);
        if meno_col.is_none() && is_meno_header(&norm) {
            meno_col = Some(idx);
        } else if priezvisko_col.is_none() && is_priezvisko_header(&norm) {
            priezvisko_col = Some(idx);
        } else if uvazok_col.is_none() && is_uvazok_header(&norm) {
            uvazok_col = Some(idx);
        }
    }

    if meno_col.is_some() || priezvisko_col.is_some() || uvazok_col.is_some() {
        (true, meno_col, priezvisko_col, uvazok_col)
    } else if max_cols >= 2 {
        (false, Some(0), Some(1), None)
    } else if max_cols == 1 {
        (false, Some(0), None, None)
    } else {
        (false, None, None, None)
    }
}

fn build_headers(
    raw_rows: &[(usize, Vec<String>)],
    max_cols: usize,
    has_header_row: bool,
) -> Vec<String> {
    let mut headers = Vec::with_capacity(max_cols);
    let first_row = if has_header_row {
        raw_rows.first().map(|(_, cells)| cells.as_slice())
    } else {
        None
    };

    for idx in 0..max_cols {
        let label = first_row
            .and_then(|cells| cells.get(idx))
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| format!("Stĺpec {}", idx + 1));
        headers.push(label);
    }

    headers
}

pub fn parse_import_file(path: &Path, requested_sheet: Option<&str>) -> Result<ParsedSheet, String> {
    if !path.is_file() {
        return Err("Vybraný súbor neexistuje.".to_string());
    }

    let metadata = std::fs::metadata(path).map_err(|err| {
        log::error!("[import] Failed to read metadata for {}: {err}", path.display());
        "Nepodarilo sa prečítať vybraný súbor.".to_string()
    })?;
    if metadata.len() > MAX_IMPORT_FILE_BYTES {
        return Err("Súbor je príliš veľký (maximum je 10 MB).".to_string());
    }

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.display().to_string());

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();

    match ext.as_str() {
        "csv" => {
            let bytes = std::fs::read(path).map_err(|err| {
                log::error!("[import] Failed to read CSV {}: {err}", path.display());
                "Nepodarilo sa prečítať CSV súbor.".to_string()
            })?;
            let decoded = decode_csv_bytes(&bytes);
            let raw_rows = parse_csv_rows(&decoded);
            let max_cols = raw_rows.iter().map(|(_, r)| r.len()).max().unwrap_or(0);
            Ok(ParsedSheet {
                file_name,
                sheet_names: vec!["CSV".to_string()],
                selected_sheet: "CSV".to_string(),
                raw_rows,
                max_cols,
            })
        }
        "xlsx" | "xls" | "ods" => {
            let mut workbook = open_workbook_auto(path).map_err(|err| {
                log::error!("[import] Failed to open workbook {}: {err}", path.display());
                "Nepodarilo sa otvoriť tabuľkový súbor. Skontrolujte, či súbor nie je poškodený alebo zaheslovaný.".to_string()
            })?;

            let sheet_names = workbook.sheet_names();
            if sheet_names.is_empty() {
                return Err("Súbor neobsahuje žiadny hárok.".to_string());
            }

            let selected_sheet = match requested_sheet {
                Some(name) if sheet_names.iter().any(|s| s == name) => name.to_string(),
                Some(_) => return Err("Vybraný hárok v súbore neexistuje.".to_string()),
                None => sheet_names[0].clone(),
            };

            let range = workbook.worksheet_range(&selected_sheet).map_err(|err| {
                log::error!(
                    "[import] Failed to read sheet '{}' in {}: {err}",
                    selected_sheet,
                    path.display()
                );
                "Nepodarilo sa načítať údaje z vybraného hárku.".to_string()
            })?;

            let start_row = range.start().map(|(r, _)| r as usize).unwrap_or(0);
            let mut raw_rows: Vec<(usize, Vec<String>)> = Vec::new();
            let mut max_cols = 0usize;

            for (offset, row) in range.rows().enumerate() {
                let cells: Vec<String> = row.iter().map(cell_to_string).collect();
                if cells.iter().any(|c| !c.is_empty()) {
                    max_cols = max_cols.max(cells.len());
                    raw_rows.push((start_row + offset + 1, cells));
                }
            }

            Ok(ParsedSheet {
                file_name,
                sheet_names,
                selected_sheet,
                raw_rows,
                max_cols,
            })
        }
        _ => Err(
            "Nepodporovaný formát súboru. Podporované sú .xlsx, .xls, .ods a .csv.".to_string(),
        ),
    }
}

pub fn extract_import_auto(parsed: ParsedSheet) -> Result<ExtractedImport, String> {
    let (has_header_row, detected_meno_col, detected_priezvisko_col, detected_uvazok_col) =
        detect_columns_from_first_row(&parsed.raw_rows, parsed.max_cols);
    let meno_col = detected_meno_col.unwrap_or(0);
    let priezvisko_col = detected_priezvisko_col.unwrap_or(1);

    extract_import_with_mapping(
        parsed,
        meno_col,
        priezvisko_col,
        detected_uvazok_col,
        has_header_row,
        Some((detected_meno_col, detected_priezvisko_col, detected_uvazok_col)),
    )
}

pub fn extract_import_explicit(
    parsed: ParsedSheet,
    meno_col: usize,
    priezvisko_col: usize,
    uvazok_col: Option<usize>,
    has_header_row: bool,
) -> Result<ExtractedImport, String> {
    let auto_detected = if has_header_row {
        let (_, det_meno, det_priezvisko, det_uvazok) =
            detect_columns_from_first_row(&parsed.raw_rows, parsed.max_cols);
        Some((det_meno, det_priezvisko, det_uvazok))
    } else {
        None
    };

    extract_import_with_mapping(
        parsed,
        meno_col,
        priezvisko_col,
        uvazok_col,
        has_header_row,
        auto_detected,
    )
}

fn extract_import_with_mapping(
    parsed: ParsedSheet,
    meno_col: usize,
    priezvisko_col: usize,
    uvazok_col: Option<usize>,
    has_header_row: bool,
    auto_detected: Option<(Option<usize>, Option<usize>, Option<usize>)>,
) -> Result<ExtractedImport, String> {
    let (detected_meno_col, detected_priezvisko_col, detected_uvazok_col) = match auto_detected {
        Some(cols) => cols,
        None => (
            (meno_col < parsed.max_cols).then_some(meno_col),
            (priezvisko_col < parsed.max_cols).then_some(priezvisko_col),
            uvazok_col.filter(|&idx| idx < parsed.max_cols),
        ),
    };

    let headers = build_headers(&parsed.raw_rows, parsed.max_cols, has_header_row);
    let data_slice = if has_header_row && !parsed.raw_rows.is_empty() {
        &parsed.raw_rows[1..]
    } else {
        &parsed.raw_rows[..]
    };

    if data_slice.len() > MAX_IMPORT_DATA_ROWS {
        return Err(format!(
            "Súbor obsahuje príliš veľa riadkov (maximum je {MAX_IMPORT_DATA_ROWS} riadkov)."
        ));
    }

    let rows = data_slice
        .iter()
        .map(|(row_number, cells)| {
            let meno = cells.get(meno_col).cloned().unwrap_or_default();
            let priezvisko = cells.get(priezvisko_col).cloned().unwrap_or_default();
            let uvazok_percent = match uvazok_col {
                Some(idx) => {
                    let raw = cells.get(idx).map(String::as_str).unwrap_or("");
                    parse_uvazok_cell(raw)
                }
                None => Ok(100.0),
            };
            ImportCandidateRow {
                row_number: *row_number,
                meno,
                priezvisko,
                uvazok_percent,
            }
        })
        .collect();

    Ok(ExtractedImport {
        file_name: parsed.file_name,
        sheet_names: parsed.sheet_names,
        selected_sheet: parsed.selected_sheet,
        headers,
        detected_meno_col,
        detected_priezvisko_col,
        detected_uvazok_col,
        has_header_row,
        rows,
    })
}

fn crc32_ieee(data: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &byte in data {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xEDB8_8320;
            } else {
                crc >>= 1;
            }
        }
    }
    !crc
}

fn build_stored_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut central_dir = Vec::new();

    for &(name, data) in entries {
        let name_bytes = name.as_bytes();
        let crc = crc32_ieee(data);
        let size = data.len() as u32;
        let offset = out.len() as u32;

        // Local file header
        out.extend_from_slice(&0x0403_4B50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        out.extend_from_slice(&0u16.to_le_bytes()); // flags
        out.extend_from_slice(&0u16.to_le_bytes()); // method: stored
        out.extend_from_slice(&0u16.to_le_bytes()); // mod time
        out.extend_from_slice(&0x5421u16.to_le_bytes()); // mod date
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra len
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(data);

        // Central directory header
        central_dir.extend_from_slice(&0x0201_4B50u32.to_le_bytes());
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version made by
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version needed
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // flags
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // method: stored
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // mod time
        central_dir.extend_from_slice(&0x5421u16.to_le_bytes()); // mod date
        central_dir.extend_from_slice(&crc.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // extra len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // comment len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // disk number
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
        central_dir.extend_from_slice(&0u32.to_le_bytes()); // external attrs
        central_dir.extend_from_slice(&offset.to_le_bytes());
        central_dir.extend_from_slice(name_bytes);
    }

    let cd_offset = out.len() as u32;
    let cd_size = central_dir.len() as u32;
    let count = entries.len() as u16;
    out.extend_from_slice(&central_dir);

    // End of central directory record
    out.extend_from_slice(&0x0605_4B50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // disk number
    out.extend_from_slice(&0u16.to_le_bytes()); // start disk
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // comment len

    out
}

/// Generates a minimal, standards-compliant OOXML `.xlsx` template workbook
/// with sheet `"Zamestnanci"` and headers `A1 = "Meno"`, `B1 = "Priezvisko"`.
pub fn generate_employees_template_xlsx() -> Vec<u8> {
    const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>"#;

    const ROOT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#;

    const WORKBOOK: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Zamestnanci" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>"#;

    const WORKBOOK_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>"#;

    const STYLES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>"#;

    const SHARED_STRINGS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">
  <si><t>Meno</t></si>
  <si><t>Priezvisko</t></si>
  <si><t>Úväzok (%)</t></si>
</sst>"#;

    const SHEET1: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="24" customWidth="1"/>
    <col min="2" max="2" width="28" customWidth="1"/>
    <col min="3" max="3" width="16" customWidth="1"/>
  </cols>
  <sheetData>
    <row r="1">
      <c r="A1" t="s" s="1"><v>0</v></c>
      <c r="B1" t="s" s="1"><v>1</v></c>
      <c r="C1" t="s" s="1"><v>2</v></c>
    </row>
  </sheetData>
</worksheet>"#;

    build_stored_zip(&[
        ("[Content_Types].xml", CONTENT_TYPES.as_bytes()),
        ("_rels/.rels", ROOT_RELS.as_bytes()),
        ("xl/workbook.xml", WORKBOOK.as_bytes()),
        ("xl/_rels/workbook.xml.rels", WORKBOOK_RELS.as_bytes()),
        ("xl/styles.xml", STYLES.as_bytes()),
        ("xl/sharedStrings.xml", SHARED_STRINGS.as_bytes()),
        ("xl/worksheets/sheet1.xml", SHEET1.as_bytes()),
    ])
}

fn xml_escape_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        let code = c as u32;
        let allowed = matches!(code, 0x9 | 0xA | 0xD)
            || (0x20..=0xD7FF).contains(&code)
            || (0xE000..=0xFFFD).contains(&code)
            || code >= 0x10000;
        if !allowed {
            continue;
        }
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            other => out.push(other),
        }
    }
    out
}

fn cents_to_decimal_string(cents: i64) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.unsigned_abs();
    format!("{sign}{}.{:02}", abs / 100, abs % 100)
}

fn inline_str_cell(reference: &str, style: u32, text: &str) -> String {
    format!(
        r#"<c r="{reference}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{}</t></is></c>"#,
        xml_escape_text(text)
    )
}

/// Generates a minimal OOXML `.xlsx` report workbook (sheet `"Report"`):
/// title, period, blank row, headers, data rows and a `Celkom` total row with a SUM formula.
pub fn generate_report_xlsx(title: &str, period: &str, rows: &[ExportReportRow]) -> Vec<u8> {
    const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>"#;

    const ROOT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#;

    const WORKBOOK: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Report" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>"#;

    const WORKBOOK_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#;

    // cellXfs: 0 = default, 1 = bold, 2 = currency, 3 = bold currency
    const STYLES: &str = r##"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00&quot; €&quot;"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
  </cellXfs>
</styleSheet>"##;

    const HEADER_ROW: u32 = 4;
    const FIRST_DATA_ROW: u32 = 5;

    let mut width_a = 22usize;
    let mut width_b = 24usize;
    let mut width_c = 18usize;
    for row in rows {
        width_a = width_a.max(row.meno.chars().count() + 2);
        width_b = width_b.max(row.priezvisko.chars().count() + 2);
    }
    width_a = width_a.min(60);
    width_b = width_b.min(60);
    width_c = width_c.max("Preplatené (€)".chars().count() + 4);

    let mut sheet_data = String::new();
    sheet_data.push_str(&format!(
        "<row r=\"1\">{}</row>",
        inline_str_cell("A1", 1, title)
    ));
    sheet_data.push_str(&format!(
        "<row r=\"2\">{}</row>",
        inline_str_cell("A2", 0, period)
    ));
    sheet_data.push_str(&format!(
        "<row r=\"{HEADER_ROW}\">{}{}{}</row>",
        inline_str_cell(&format!("A{HEADER_ROW}"), 1, "Meno"),
        inline_str_cell(&format!("B{HEADER_ROW}"), 1, "Priezvisko"),
        inline_str_cell(&format!("C{HEADER_ROW}"), 1, "Preplatené (€)"),
    ));

    let mut total_cents: i64 = 0;
    let mut row_number = FIRST_DATA_ROW;
    for row in rows {
        let cents = if row.preplatene.is_finite() {
            (row.preplatene * 100.0).round() as i64
        } else {
            0
        };
        total_cents += cents;
        sheet_data.push_str(&format!(
            "<row r=\"{row_number}\">{}{}<c r=\"C{row_number}\" s=\"2\"><v>{}</v></c></row>",
            inline_str_cell(&format!("A{row_number}"), 0, &row.meno),
            inline_str_cell(&format!("B{row_number}"), 0, &row.priezvisko),
            cents_to_decimal_string(cents)
        ));
        row_number += 1;
    }

    let total_value = cents_to_decimal_string(total_cents);
    let total_cell = if rows.is_empty() {
        format!("<c r=\"C{row_number}\" s=\"3\"><v>{total_value}</v></c>")
    } else {
        let last_data_row = row_number - 1;
        format!(
            "<c r=\"C{row_number}\" s=\"3\"><f>SUM(C{FIRST_DATA_ROW}:C{last_data_row})</f><v>{total_value}</v></c>"
        )
    };
    sheet_data.push_str(&format!(
        "<row r=\"{row_number}\">{}{total_cell}</row>",
        inline_str_cell(&format!("A{row_number}"), 1, "Celkom")
    ));

    let sheet = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="{width_a}" customWidth="1"/>
    <col min="2" max="2" width="{width_b}" customWidth="1"/>
    <col min="3" max="3" width="{width_c}" customWidth="1"/>
  </cols>
  <sheetData>{sheet_data}</sheetData>
</worksheet>"#
    );

    build_stored_zip(&[
        ("[Content_Types].xml", CONTENT_TYPES.as_bytes()),
        ("_rels/.rels", ROOT_RELS.as_bytes()),
        ("xl/workbook.xml", WORKBOOK.as_bytes()),
        ("xl/_rels/workbook.xml.rels", WORKBOOK_RELS.as_bytes()),
        ("xl/styles.xml", STYLES.as_bytes()),
        ("xl/worksheets/sheet1.xml", sheet.as_bytes()),
    ])
}

#[cfg(test)]
mod import_tests {
    use super::*;
    use calamine::open_workbook_auto_from_rs;
    use std::io::Cursor;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn create_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "rekre-import-{label}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn build_two_sheet_xlsx() -> Vec<u8> {
        const CONTENT_TYPES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>"#;

        const ROOT_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#;

        const WORKBOOK: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Prehľad" sheetId="1" r:id="rId1"/>
    <sheet name="Ľudia" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>"#;

        const WORKBOOK_RELS: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>"#;

        const SHEET1: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Krstné meno</t></is></c>
      <c r="B1" t="inlineStr"><is><t>Oddelenie</t></is></c>
      <c r="C1" t="inlineStr"><is><t>Priezvisko</t></is></c>
    </row>
    <row r="3">
      <c r="A3" t="inlineStr"><is><t>Ján</t></is></c>
      <c r="B3" t="inlineStr"><is><t>IT</t></is></c>
      <c r="C3" t="inlineStr"><is><t>Novák</t></is></c>
    </row>
  </sheetData>
</worksheet>"#;

        const SHEET2: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Eva</t></is></c>
      <c r="B1" t="inlineStr"><is><t>Kováčová</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>Peter</t></is></c>
      <c r="B2" t="inlineStr"><is><t>Šťastný</t></is></c>
    </row>
  </sheetData>
</worksheet>"#;

        build_stored_zip(&[
            ("[Content_Types].xml", CONTENT_TYPES.as_bytes()),
            ("_rels/.rels", ROOT_RELS.as_bytes()),
            ("xl/workbook.xml", WORKBOOK.as_bytes()),
            ("xl/_rels/workbook.xml.rels", WORKBOOK_RELS.as_bytes()),
            ("xl/worksheets/sheet1.xml", SHEET1.as_bytes()),
            ("xl/worksheets/sheet2.xml", SHEET2.as_bytes()),
        ])
    }

    #[test]
    fn template_xlsx_opens_in_calamine_with_exact_headers() {
        let bytes = generate_employees_template_xlsx();
        let mut wb = open_workbook_auto_from_rs(Cursor::new(bytes.clone())).unwrap();
        assert_eq!(wb.sheet_names(), vec!["Zamestnanci".to_string()]);
        let range = wb.worksheet_range("Zamestnanci").unwrap();
        let rows: Vec<Vec<String>> = range
            .rows()
            .map(|r| r.iter().map(cell_to_string).collect())
            .collect();
        assert_eq!(
            rows,
            vec![vec![
                "Meno".to_string(),
                "Priezvisko".to_string(),
                "Úväzok (%)".to_string(),
            ]]
        );

        // Also round-trip via parse_import_file
        let dir = create_temp_dir("template");
        let path = dir.join("sablona_zamestnanci.xlsx");
        std::fs::write(&path, &bytes).unwrap();
        let parsed = parse_import_file(&path, None).unwrap();
        let extracted = extract_import_auto(parsed).unwrap();
        assert_eq!(extracted.selected_sheet, "Zamestnanci");
        assert!(extracted.has_header_row);
        assert_eq!(extracted.detected_meno_col, Some(0));
        assert_eq!(extracted.detected_priezvisko_col, Some(1));
        assert_eq!(extracted.detected_uvazok_col, Some(2));
        assert_eq!(extracted.headers, vec!["Meno", "Priezvisko", "Úväzok (%)"]);
        assert!(extracted.rows.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn report_xlsx_round_trips_title_period_headers_rows_and_total() {
        let rows = vec![
            ExportReportRow {
                meno: "Ján".to_string(),
                priezvisko: "Novák & Syn <test>".to_string(),
                preplatene: 55.0,
            },
            ExportReportRow {
                meno: "Eva\u{0001}".to_string(),
                priezvisko: "Čierna".to_string(),
                preplatene: 1.27,
            },
            ExportReportRow {
                meno: "Peter".to_string(),
                priezvisko: "Šťastný".to_string(),
                preplatene: 0.1 + 0.2,
            },
        ];
        let bytes = generate_report_xlsx("Report „Rekreačné“ 2025", "Ročný report 2025", &rows);

        let mut wb = open_workbook_auto_from_rs(Cursor::new(bytes)).unwrap();
        assert_eq!(wb.sheet_names(), vec!["Report".to_string()]);
        let range = wb.worksheet_range("Report").unwrap();
        let grid: Vec<Vec<Data>> = range.rows().map(|r| r.to_vec()).collect();

        assert_eq!(cell_to_string(&grid[0][0]), "Report „Rekreačné“ 2025");
        assert_eq!(cell_to_string(&grid[1][0]), "Ročný report 2025");
        assert!(grid[2].iter().all(|c| cell_to_string(c).is_empty()));
        assert_eq!(
            grid[3].iter().map(cell_to_string).collect::<Vec<_>>(),
            vec!["Meno", "Priezvisko", "Preplatené (€)"]
        );

        assert_eq!(cell_to_string(&grid[4][0]), "Ján");
        assert_eq!(cell_to_string(&grid[4][1]), "Novák & Syn <test>");
        assert_eq!(grid[4][2], Data::Float(55.0));
        assert_eq!(cell_to_string(&grid[5][0]), "Eva");
        assert_eq!(grid[5][2], Data::Float(1.27));
        assert_eq!(grid[6][2], Data::Float(0.3));

        assert_eq!(cell_to_string(&grid[7][0]), "Celkom");
        assert_eq!(grid[7][2], Data::Float(56.57));

        let formulas = wb.worksheet_formula("Report").unwrap();
        assert!(formulas
            .rows()
            .any(|r| r.iter().any(|f| f == "SUM(C5:C7)")));
    }

    #[test]
    fn report_xlsx_with_no_rows_has_zero_total_without_formula() {
        let bytes = generate_report_xlsx("Prázdny", "2025", &[]);
        let mut wb = open_workbook_auto_from_rs(Cursor::new(bytes)).unwrap();
        let range = wb.worksheet_range("Report").unwrap();
        let grid: Vec<Vec<Data>> = range.rows().map(|r| r.to_vec()).collect();
        assert_eq!(cell_to_string(&grid[4][0]), "Celkom");
        assert_eq!(grid[4][2], Data::Float(0.0));
        let formulas = wb.worksheet_formula("Report").unwrap();
        assert!(formulas.rows().all(|r| r.iter().all(|f| f.is_empty())));
    }

    #[test]
    fn multi_sheet_xlsx_parses_headers_skips_empty_rows_and_switches_sheets() {
        let dir = create_temp_dir("multisheet");
        let path = dir.join("employees.xlsx");
        std::fs::write(&path, build_two_sheet_xlsx()).unwrap();

        let parsed_default = parse_import_file(&path, None).unwrap();
        assert_eq!(parsed_default.sheet_names, vec!["Prehľad", "Ľudia"]);
        assert_eq!(parsed_default.selected_sheet, "Prehľad");
        let extracted = extract_import_auto(parsed_default).unwrap();
        assert!(extracted.has_header_row);
        assert_eq!(extracted.detected_meno_col, Some(0));
        assert_eq!(extracted.detected_priezvisko_col, Some(2));
        assert_eq!(extracted.detected_uvazok_col, None);
        assert_eq!(
            extracted.rows,
            vec![ImportCandidateRow {
                row_number: 3,
                meno: "Ján".to_string(),
                priezvisko: "Novák".to_string(),
                uvazok_percent: Ok(100.0),
            }]
        );

        // Second sheet has no header row -> defaults to cols (0, 1) with synthetic headers
        let parsed_second = parse_import_file(&path, Some("Ľudia")).unwrap();
        let extracted_second = extract_import_auto(parsed_second).unwrap();
        assert!(!extracted_second.has_header_row);
        assert_eq!(extracted_second.headers, vec!["Stĺpec 1", "Stĺpec 2"]);
        assert_eq!(extracted_second.detected_meno_col, Some(0));
        assert_eq!(extracted_second.detected_priezvisko_col, Some(1));
        assert_eq!(extracted_second.detected_uvazok_col, None);
        assert_eq!(
            extracted_second.rows,
            vec![
                ImportCandidateRow {
                    row_number: 1,
                    meno: "Eva".to_string(),
                    priezvisko: "Kováčová".to_string(),
                    uvazok_percent: Ok(100.0),
                },
                ImportCandidateRow {
                    row_number: 2,
                    meno: "Peter".to_string(),
                    priezvisko: "Šťastný".to_string(),
                    uvazok_percent: Ok(100.0),
                },
            ]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn csv_parses_semicolon_comma_tab_quotes_utf8_bom_and_windows_1250() {
        let dir = create_temp_dir("csv");

        // 1) UTF-8 with BOM + semicolon + escaped quotes
        let bom_csv = dir.join("semicolon.csv");
        let mut bom_bytes = vec![0xEF, 0xBB, 0xBF];
        bom_bytes.extend_from_slice(
            "Meno;Priezvisko\r\n\"Ján \"\"Janko\"\"\";Novák\r\n\r\nMária;Čierna\r\n".as_bytes(),
        );
        std::fs::write(&bom_csv, bom_bytes).unwrap();
        let parsed = parse_import_file(&bom_csv, None).unwrap();
        assert_eq!(parsed.sheet_names, vec!["CSV"]);
        let extracted = extract_import_auto(parsed).unwrap();
        assert!(extracted.has_header_row);
        assert_eq!(extracted.detected_uvazok_col, None);
        assert_eq!(
            extracted.rows,
            vec![
                ImportCandidateRow {
                    row_number: 2,
                    meno: "Ján \"Janko\"".to_string(),
                    priezvisko: "Novák".to_string(),
                    uvazok_percent: Ok(100.0),
                },
                ImportCandidateRow {
                    row_number: 4,
                    meno: "Mária".to_string(),
                    priezvisko: "Čierna".to_string(),
                    uvazok_percent: Ok(100.0),
                },
            ]
        );

        // 2) Comma-delimited with English headers
        let comma_csv = dir.join("comma.csv");
        std::fs::write(
            &comma_csv,
            "Last Name,First Name\n\"Hronec, Jr.\",Peter\n",
        )
        .unwrap();
        let extracted_comma =
            extract_import_auto(parse_import_file(&comma_csv, None).unwrap()).unwrap();
        assert!(extracted_comma.has_header_row);
        assert_eq!(extracted_comma.detected_meno_col, Some(1));
        assert_eq!(extracted_comma.detected_priezvisko_col, Some(0));
        assert_eq!(
            extracted_comma.rows,
            vec![ImportCandidateRow {
                row_number: 2,
                meno: "Peter".to_string(),
                priezvisko: "Hronec, Jr.".to_string(),
                uvazok_percent: Ok(100.0),
            }]
        );

        // 3) Tab-delimited headerless
        let tab_csv = dir.join("tab.csv");
        std::fs::write(&tab_csv, "Anna\tKováčová\nLukáš\tŽiak\n").unwrap();
        let extracted_tab =
            extract_import_auto(parse_import_file(&tab_csv, None).unwrap()).unwrap();
        assert!(!extracted_tab.has_header_row);
        assert_eq!(extracted_tab.headers, vec!["Stĺpec 1", "Stĺpec 2"]);
        assert_eq!(
            extracted_tab.rows,
            vec![
                ImportCandidateRow {
                    row_number: 1,
                    meno: "Anna".to_string(),
                    priezvisko: "Kováčová".to_string(),
                    uvazok_percent: Ok(100.0),
                },
                ImportCandidateRow {
                    row_number: 2,
                    meno: "Lukáš".to_string(),
                    priezvisko: "Žiak".to_string(),
                    uvazok_percent: Ok(100.0),
                },
            ]
        );

        // 4) Windows-1250 Slovak diacritics (Šťastný, Ľuboš, Žofia, Čierny)
        // Š=0x8A, ť=0x9D, á=0xE1, ý=0xFD, Ľ=0xBC, š=0x9A, Ž=0x8E, Č=0xC8
        let cp1250_csv = dir.join("cp1250.csv");
        let cp1250_bytes: Vec<u8> = vec![
            b'M', b'e', b'n', b'o', b';', b'P', b'r', b'i', b'e', b'z', b'v', b'i', b's', b'k',
            b'o', b'\n', // Ľuboš;Šťastný
            0xBC, b'u', b'b', b'o', 0x9A, b';', 0x8A, 0x9D, b'a', b's', b't', b'n', 0xFD, b'\n',
            // Žofia;Čierny
            0x8E, b'o', b'f', b'i', b'a', b';', 0xC8, b'i', b'e', b'r', b'n', b'y', b'\n',
        ];
        std::fs::write(&cp1250_csv, cp1250_bytes).unwrap();
        let extracted_cp =
            extract_import_auto(parse_import_file(&cp1250_csv, None).unwrap()).unwrap();
        assert!(extracted_cp.has_header_row);
        assert_eq!(
            extracted_cp.rows,
            vec![
                ImportCandidateRow {
                    row_number: 2,
                    meno: "Ľuboš".to_string(),
                    priezvisko: "Šťastný".to_string(),
                    uvazok_percent: Ok(100.0),
                },
                ImportCandidateRow {
                    row_number: 3,
                    meno: "Žofia".to_string(),
                    priezvisko: "Čierny".to_string(),
                    uvazok_percent: Ok(100.0),
                },
            ]
        );

        // 5) Unsupported extension rejected
        let bad_ext = dir.join("notes.txt");
        std::fs::write(&bad_ext, b"hello").unwrap();
        assert!(parse_import_file(&bad_ext, None).is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn csv_import_detects_and_parses_optional_uvazok_column() {
        let dir = create_temp_dir("csv-uvazok");
        let path = dir.join("uvazok.csv");
        std::fs::write(
            &path,
            concat!(
                "Meno;Priezvisko;Úväzok (%)\n",
                "Anna;Polovičná;50\n",
                "Boris;Percento;50%\n",
                "Cyril;Desatinná;50,5\n",
                "Dana;Medzera;50.5 %\n",
                "Eva;Prázdna;\n",
                "Filip;Nula;0\n",
                "Greta;Záporná;-10\n",
                "Hugo;Viac;150\n",
                "Ivan;Text;abc\n",
            ),
        )
        .unwrap();

        let extracted = extract_import_auto(parse_import_file(&path, None).unwrap()).unwrap();
        assert!(extracted.has_header_row);
        assert_eq!(extracted.detected_meno_col, Some(0));
        assert_eq!(extracted.detected_priezvisko_col, Some(1));
        assert_eq!(extracted.detected_uvazok_col, Some(2));
        assert_eq!(extracted.rows.len(), 9);

        assert_eq!(extracted.rows[0].uvazok_percent, Ok(50.0));
        assert_eq!(extracted.rows[1].uvazok_percent, Ok(50.0));
        assert_eq!(extracted.rows[2].uvazok_percent, Ok(50.5));
        assert_eq!(extracted.rows[3].uvazok_percent, Ok(50.5));
        assert_eq!(extracted.rows[4].uvazok_percent, Ok(100.0));
        assert_eq!(extracted.rows[5].uvazok_percent, Err(()));
        assert_eq!(extracted.rows[6].uvazok_percent, Err(()));
        assert_eq!(extracted.rows[7].uvazok_percent, Err(()));
        assert_eq!(extracted.rows[8].uvazok_percent, Err(()));

        // English FTE header auto-detection
        let fte_path = dir.join("fte.csv");
        std::fs::write(&fte_path, "First Name,Last Name,FTE\nJane,Doe,75%\n").unwrap();
        let fte_extracted =
            extract_import_auto(parse_import_file(&fte_path, None).unwrap()).unwrap();
        assert_eq!(fte_extracted.detected_uvazok_col, Some(2));
        assert_eq!(fte_extracted.rows[0].uvazok_percent, Ok(75.0));

        // Explicit preview with uvazok_col=None (e.g., after switching from a 2-column sheet
        // to a 3-column sheet) still reports freshly detected detected_uvazok_col from headers,
        // while extracting rows using the caller's explicit mapping.
        let explicit_switched =
            extract_import_explicit(parse_import_file(&path, None).unwrap(), 0, 1, None, true)
                .unwrap();
        assert_eq!(explicit_switched.detected_meno_col, Some(0));
        assert_eq!(explicit_switched.detected_priezvisko_col, Some(1));
        assert_eq!(explicit_switched.detected_uvazok_col, Some(2));
        assert_eq!(explicit_switched.rows[0].uvazok_percent, Ok(100.0));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
