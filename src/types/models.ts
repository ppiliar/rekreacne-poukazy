export type ApprovalStatus = 'Schválené' | 'Čakajúce' | 'Zamietnuté'

export type ThemeMode = 'light' | 'dark'

export interface ThemeState {
  mode: ThemeMode
}

export interface Zamestnanec {
  ID: number
  Meno: string
  Priezvisko: string
  Archivovany: number
  DokladyCount: number
  DokladyCountRok?: number
  RekrePreplateneRok?: number
  SportPreplateneRok?: number
  CakajuceCount?: number
  UvazokPercent?: number
}

export interface Doklad {
  ID: number
  Suma: number
  Preplatene: number
  Datum: string
  Schvalene: ApprovalStatus
  Poznamka: string
  Rok: number
  ZAM_ID: number
}

export interface SportDoklad {
  ID: number
  Suma: number
  Preplatene: number
  Datum: string
  Schvalene: ApprovalStatus
  Poznamka: string
  Rok: number
  ZAM_ID: number
  DietaMeno: string
  DietaPriezvisko: string
  DietaDatumNarodenia: string
  OrganizaciaNazov: string
  ObdobieOd: string
  ObdobieDo: string
  Clenstvo6M: number
  TrvalyPobytSR: number
}

export interface SportChildProfile {
  DietaMeno: string | null
  DietaPriezvisko: string | null
  DietaDatumNarodenia: string | null
  OrganizaciaNazov: string | null
  Clenstvo6M: number
  TrvalyPobytSR: number
}

export interface RecalcPreview {
  affectedCount: number
  currentTotal: number
  recalculatedTotal: number
}

export interface Rok {
  Rok: number
}

export interface ReportRow {
  ID: number
  Meno: string
  Priezvisko: string
  TotalPreplatene: number
  DokladyCount: number
}

export interface ReportsFilterState {
  docType: 'doklady' | 'sport'
  periodType: 'year' | 'month'
  rok: number | null
  mesiac: number
}

export interface DokladEditPayload {
  zamId: number
  dokladId: number
}

export type ViewName =
  | 'Zamestnanci'
  | 'ZamestnanciAdd'
  | 'ZamestnanciEdit'
  | 'Doklady'
  | 'DokladyAdd'
  | 'DokladyEdit'
  | 'SportDoklady'
  | 'SportDokladyAdd'
  | 'SportDokladyEdit'
  | 'Reports'

export interface ViewPayloadMap {
  Zamestnanci: undefined
  ZamestnanciAdd: undefined
  ZamestnanciEdit: number | string
  Doklady: number | string
  DokladyAdd: number | string
  DokladyEdit: DokladEditPayload
  SportDoklady: number | string
  SportDokladyAdd: number | string
  SportDokladyEdit: DokladEditPayload
  Reports: undefined
}

export type NumericInput = number | string | null | undefined

export type DateInput = Date | string | null | undefined

export type EmployeeFilter = 'active' | 'archived' | 'all'

export interface UiState {
  zamestnanciSearch: string
  zamestnanciFilter: EmployeeFilter
  zamestnanciRok: number
  zamestnanciOnlyPending: boolean
  zamestnanciSortField: string
  zamestnanciSortOrder: 1 | -1
  selectedRokByScope: Record<string, number>
  currentEmployee: Zamestnanec | null
  reportsFilter: ReportsFilterState
}

export type ImportRowStatus =
  | 'valid'
  | 'duplicate_active'
  | 'duplicate_archived'
  | 'duplicate_in_file'
  | 'invalid'

export interface ImportPreviewRow {
  rowNumber: number
  meno: string
  priezvisko: string
  uvazokPercent: number
  status: ImportRowStatus
  reason: string | null
}

export interface ImportSummary {
  validCount: number
  duplicateActiveCount: number
  duplicateArchivedCount: number
  duplicateInFileCount: number
  invalidCount: number
}

export interface ImportFilePreview {
  fileName: string
  sheetNames: string[]
  selectedSheet: string
  headers: string[]
  detectedMenoCol: number | null
  detectedPriezviskoCol: number | null
  detectedUvazokCol: number | null
  hasHeaderRow: boolean
  totalRows: number
  rows: ImportPreviewRow[]
  summary: ImportSummary
}

export interface ImportCommitResult {
  importedCount: number
  skippedDuplicateActive: number
  skippedDuplicateArchived: number
  skippedDuplicateInFile: number
  skippedInvalid: number
}
