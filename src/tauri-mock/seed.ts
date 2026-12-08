import type { ApprovalStatus, Doklad, SportDoklad, Zamestnanec } from '../types/models'
import { computeAnnualLimitCents, fromCents, PREPLATENIE_RATE_PERCENT, toCents } from '../utils/money'

const FIRST_NAMES = [
  'Ján',
  'Mária',
  'Peter',
  'Anna',
  'Tomáš',
  'Eva',
  'Lukáš',
  'Zuzana',
  'Martin',
  'Katarína',
  'Michal',
  'Petra',
  'Jakub',
  'Lucia',
  'Marek',
  'Jana',
  'Filip',
  'Veronika',
  'Ondrej',
  'Simona',
  'Róbert',
  'Monika',
  'Patrik',
  'Kristína',
  'Adam'
]

const LAST_NAMES = [
  'Novák',
  'Kováčová',
  'Horváth',
  'Vargová',
  'Szabó',
  'Molnárová',
  'Tóth',
  'Kučerová',
  'Bielik',
  'Poláková',
  'Kráľ',
  'Lukáčová',
  'Urban',
  'Bartošová',
  'Dvořák',
  'Šimková',
  'Hudák',
  'Farkašová',
  'Mészáros',
  'Kollárová',
  'Baláž',
  'Oravcová',
  'Gábor',
  'Hrušková',
  'Veselý'
]

const DESTINATIONS = [
  'Slovensko – Vysoké Tatry',
  'Chorvátsko – Makarská',
  'Taliansko – Rimini',
  'Rakúsko – Alpy',
  'Grécko – Kréta',
  'Česko – Praha',
  'Slovensko – Liptov',
  'Španielsko – Malaga',
  'Maďarsko – Hévíz',
  'Slovensko – Bojnice'
]

export interface SeedDataset {
  zamestnanci: Zamestnanec[]
  doklady: Doklad[]
  sportDoklady: SportDoklad[]
  nextEmployeeId: number
  nextDokladId: number
  nextSportDokladId: number
}

export function createSeedDataset(count = 50): SeedDataset {
  const currentYear = new Date().getFullYear()
  const zamestnanci: Zamestnanec[] = []
  const doklady: Doklad[] = []
  const sportDoklady: SportDoklad[] = []

  let nextEmployeeId = 1
  let nextDokladId = 1
  let nextSportDokladId = 1

  for (let i = 0; i < count; i++) {
    const meno = FIRST_NAMES[i % FIRST_NAMES.length]
    const baseLast = LAST_NAMES[i % LAST_NAMES.length]
    const suffix = i >= LAST_NAMES.length ? ` ${Math.floor(i / LAST_NAMES.length) + 1}` : ''
    const priezvisko = `${baseLast}${suffix}`
    const uvazokPercent = i % 10 === 4 ? 50 : i % 10 === 7 ? 75 : 100

    const emp: Zamestnanec = {
      ID: nextEmployeeId++,
      Meno: meno,
      Priezvisko: priezvisko,
      Archivovany: 0,
      UvazokPercent: uvazokPercent,
      DokladyCount: 0
    }
    zamestnanci.push(emp)

    const limitCents = computeAnnualLimitCents(uvazokPercent)
    const month = String((i % 11) + 1).padStart(2, '0')
    const day = String(((i * 3) % 25) + 1).padStart(2, '0')
    const datum = `${currentYear}-${month}-${day}`
    const suma = 180 + (i % 7) * 65
    const schvalene: ApprovalStatus = i % 9 === 8 ? 'Čakajúce' : 'Schválené'
    const sumaCents = toCents(suma)
    const rawPreplateneCents = Math.round((sumaCents * PREPLATENIE_RATE_PERCENT) / 100)
    const preplatene =
      schvalene === 'Schválené'
        ? fromCents(Math.min(rawPreplateneCents, limitCents))
        : fromCents(rawPreplateneCents)

    doklady.push({
      ID: nextDokladId++,
      Suma: suma,
      Datum: datum,
      Preplatene: preplatene,
      Schvalene: schvalene,
      Poznamka: DESTINATIONS[i % DESTINATIONS.length],
      Rok: currentYear,
      ZAM_ID: emp.ID
    })

    if (i % 3 === 0) {
      const sportSuma = 160 + (i % 4) * 40
      const sportPreplatene = fromCents(Math.min(Math.round((toCents(sportSuma) * PREPLATENIE_RATE_PERCENT) / 100), limitCents))
      sportDoklady.push({
        ID: nextSportDokladId++,
        Suma: sportSuma,
        Datum: datum,
        Preplatene: sportPreplatene,
        Schvalene: 'Schválené',
        Poznamka: 'Športový krúžok',
        Rok: currentYear,
        ZAM_ID: emp.ID,
        DietaMeno: 'Jakub',
        DietaPriezvisko: priezvisko,
        DietaDatumNarodenia: `${currentYear - 10}-05-12`,
        OrganizaciaNazov: 'ŠK Mladosť',
        ObdobieOd: `${currentYear}-01-01`,
        ObdobieDo: `${currentYear}-06-30`,
        Clenstvo6M: 1,
        TrvalyPobytSR: 1
      })
    }

    if (i < 5) {
      const prevYear = currentYear - 1
      doklady.push({
        ID: nextDokladId++,
        Suma: 300,
        Datum: `${prevYear}-07-15`,
        Preplatene: 165,
        Schvalene: 'Schválené',
        Poznamka: 'Archívny doklad z minulého roka',
        Rok: prevYear,
        ZAM_ID: emp.ID
      })
    }
  }

  return {
    zamestnanci,
    doklady,
    sportDoklady,
    nextEmployeeId,
    nextDokladId,
    nextSportDokladId
  }
}
