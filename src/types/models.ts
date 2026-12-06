export type ApprovalStatus = 'Schválené' | 'Čakajúce' | 'Zamietnuté'

export type ThemeMode = 'light' | 'dark'

export interface ThemeState {
  mode: ThemeMode
}

export interface Zamestnanec {
  ID: number
  Meno: string
  Priezvisko: string
  Archivovany?: number
  DokladyCount?: number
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

export interface Rok {
  Rok: number
}

export interface ZamestnanecReportRow {
  ID: number
  Meno: string
  Priezvisko: string
  TotalSuma: number
  TotalPreplatene: number
}

export interface ReportRow {
  ID: number
  Meno: string
  Priezvisko: string
  TotalPreplatene: number
  DokladyCount: number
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

export type NumericInput = number | string | null | undefined

export type DateInput = Date | string | null | undefined

export type EmployeeFilter = 'active' | 'archived' | 'all'

export interface UiState {
  zamestnanciSearch: string
  zamestnanciFilter: EmployeeFilter
  zamestnanciSortField: string
  zamestnanciSortOrder: number
  selectedRokByScope: Record<string, number>
  currentEmployee: Zamestnanec | null
}
