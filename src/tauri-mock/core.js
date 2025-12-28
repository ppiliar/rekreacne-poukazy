// Lightweight mock for @tauri-apps/api/core used by Playwright E2E in Vite mode=e2e.

let initialized = false
let nextEmployeeId = 1
const zamestnanci = []

let nextDokladId = 1
const doklady = []

let nextSportDokladId = 1
const sportDoklady = []

function normalizeString(value) {
  return String(value ?? '').trim()
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (value === null || value === undefined || value === '') return 0
  const parsed = Number.parseFloat(String(value).trim())
  return Number.isFinite(parsed) ? parsed : 0
}

function round2(value) {
  return Number(Math.round(Number(value) + 'e' + 2) + 'e-' + 2)
}

function computeSportPreplatene({ zamId, rok, suma, schvalene, excludeId = null }) {
  const MAX_PREPLATENIE = 275
  const PREPLATENIE_RATE = 0.55

  if (schvalene === 'Zamietnuté') return 0

  const requestedSuma = toNumber(suma)
  if (!requestedSuma || requestedSuma <= 0) return 0

  const usedApproved = sportDoklady
    .filter(d => d.ZamID === zamId && d.Rok === rok && d.Schvalene === 'Schválené' && d.ID !== excludeId)
    .reduce((sum, d) => sum + toNumber(d.Preplatene), 0)

  const requested = round2(requestedSuma * PREPLATENIE_RATE)
  const remaining = round2(Math.max(0, MAX_PREPLATENIE - round2(usedApproved)))
  return round2(Math.min(requested, remaining))
}

function resetState() {
  initialized = true

  nextEmployeeId = 1
  zamestnanci.splice(0, zamestnanci.length)

  nextDokladId = 1
  doklady.splice(0, doklady.length)

  nextSportDokladId = 1
  sportDoklady.splice(0, sportDoklady.length)
}

export async function invoke(command, args = {}) {
  switch (command) {
    case 'init_db': {
      resetState()
      return null
    }

    case 'get_zamestnanci': {
      if (!initialized) throw 'Database not initialized'
      return zamestnanci.map(z => ({ ...z }))
    }

    case 'get_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Not found'
      return { ...target }
    }

    case 'get_roky': {
      if (!initialized) throw 'Database not initialized'
      const years = Array.from(new Set(doklady.map(d => d.Rok))).sort((a, b) => b - a)
      const currentYear = new Date().getFullYear()
      if (!years.includes(currentYear)) years.unshift(currentYear)
      return years.map(y => ({ Rok: y }))
    }

    case 'get_doklady': {
      if (!initialized) throw 'Database not initialized'
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return doklady
        .filter(d => d.ZamID === zamId && d.Rok === rok)
        .map(d => ({ ...d }))
    }

    case 'add_doklad': {
      if (!initialized) throw 'Database not initialized'

      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      const newDoc = {
        ID: nextDokladId++,
        ZamID: zamId,
        Suma: toNumber(args.suma),
        Datum: normalizeString(args.datum) || '-',
        Preplatene: toNumber(args.preplatene),
        Schvalene: normalizeString(args.schvalene) || 'Čakajúce',
        Poznamka: normalizeString(args.poznamka),
        Rok: Number.isFinite(rok) && rok > 0 ? rok : new Date().getFullYear()
      }

      doklady.push(newDoc)
      return null
    }

    case 'get_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Not found'
      return { ...target }
    }

    case 'update_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = doklady.find(d => d.ID === id)
      if (!target) throw 'Not found'

      target.Suma = toNumber(args.suma)
      target.Preplatene = toNumber(args.preplatene)
      target.Datum = normalizeString(args.datum) || '-'
      target.Schvalene = normalizeString(args.schvalene) || 'Čakajúce'
      target.Poznamka = normalizeString(args.poznamka)
      target.Rok = Number(args.rok)
      return null
    }

    case 'remove_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = doklady.findIndex(d => d.ID === id)
      if (idx >= 0) doklady.splice(idx, 1)
      return null
    }

    case 'get_sport_roky': {
      if (!initialized) throw 'Database not initialized'
      const years = Array.from(new Set(sportDoklady.map(d => d.Rok))).sort((a, b) => b - a)
      const currentYear = new Date().getFullYear()
      if (!years.includes(currentYear)) years.unshift(currentYear)
      return years.map(y => ({ Rok: y }))
    }

    case 'get_sport_doklady': {
      if (!initialized) throw 'Database not initialized'
      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      return sportDoklady
        .filter(d => d.ZamID === zamId && d.Rok === rok)
        .map(d => ({ ...d }))
    }

    case 'add_sport_doklad': {
      if (!initialized) throw 'Database not initialized'

      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      const schvalene = normalizeString(args.schvalene) || 'Čakajúce'
      const suma = toNumber(args.suma)

      const preplatene = computeSportPreplatene({
        zamId,
        rok: Number.isFinite(rok) && rok > 0 ? rok : new Date().getFullYear(),
        suma,
        schvalene
      })

      const newDoc = {
        ID: nextSportDokladId++,
        ZamID: zamId,
        DietaMeno: normalizeString(args.dietaMeno),
        DietaPriezvisko: normalizeString(args.dietaPriezvisko),
        DietaDatumNarodenia: normalizeString(args.dietaDatumNarodenia),
        OrganizaciaNazov: normalizeString(args.organizaciaNazov),
        ObdobieOd: normalizeString(args.obdobieOd),
        ObdobieDo: normalizeString(args.obdobieDo),
        Clenstvo6M: Number(args.clenstvo6m) === 1 ? 1 : 0,
        TrvalyPobytSR: Number(args.trvalyPobytSr) === 1 ? 1 : 0,
        Suma: suma,
        Preplatene: preplatene,
        Datum: normalizeString(args.datum) || '-',
        Schvalene: schvalene,
        Poznamka: normalizeString(args.poznamka),
        Rok: Number.isFinite(rok) && rok > 0 ? rok : new Date().getFullYear()
      }

      sportDoklady.push(newDoc)
      return null
    }

    case 'get_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Not found'
      return { ...target }
    }

    case 'update_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = sportDoklady.find(d => d.ID === id)
      if (!target) throw 'Not found'

      const zamId = Number(args.zamId)
      const rok = Number(args.rok)
      const schvalene = normalizeString(args.schvalene) || 'Čakajúce'
      const suma = toNumber(args.suma)

      target.ZamID = zamId
      target.DietaMeno = normalizeString(args.dietaMeno)
      target.DietaPriezvisko = normalizeString(args.dietaPriezvisko)
      target.DietaDatumNarodenia = normalizeString(args.dietaDatumNarodenia)
      target.OrganizaciaNazov = normalizeString(args.organizaciaNazov)
      target.ObdobieOd = normalizeString(args.obdobieOd)
      target.ObdobieDo = normalizeString(args.obdobieDo)
      target.Clenstvo6M = Number(args.clenstvo6m) === 1 ? 1 : 0
      target.TrvalyPobytSR = Number(args.trvalyPobytSr) === 1 ? 1 : 0
      target.Suma = suma
      target.Datum = normalizeString(args.datum) || '-'
      target.Schvalene = schvalene
      target.Poznamka = normalizeString(args.poznamka)
      target.Rok = Number.isFinite(rok) && rok > 0 ? rok : new Date().getFullYear()

      target.Preplatene = computeSportPreplatene({
        zamId: target.ZamID,
        rok: target.Rok,
        suma: target.Suma,
        schvalene: target.Schvalene,
        excludeId: target.ID
      })

      return null
    }

    case 'remove_sport_doklad': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = sportDoklady.findIndex(d => d.ID === id)
      if (idx >= 0) sportDoklady.splice(idx, 1)
      return null
    }

    case 'get_yearly_doklady_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = Number(args.rok)

      // Group doklady by employee for the given year
      const empMap = new Map()
      for (const d of doklady) {
        if (d.Rok !== rok) continue
        const zam = zamestnanci.find(z => z.ID === d.ZamID)
        if (!zam) continue

        if (!empMap.has(d.ZamID)) {
          empMap.set(d.ZamID, { ID: d.ZamID, Meno: zam.Meno, Priezvisko: zam.Priezvisko, TotalPreplatene: 0, DokladyCount: 0 })
        }
        const row = empMap.get(d.ZamID)
        row.TotalPreplatene = round2(row.TotalPreplatene + toNumber(d.Preplatene))
        row.DokladyCount++
      }

      // Filter out employees with 0 preplatene
      return Array.from(empMap.values())
        .filter(r => r.TotalPreplatene > 0)
        .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk'))
    }

    case 'get_yearly_sport_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = Number(args.rok)

      const empMap = new Map()
      for (const d of sportDoklady) {
        if (d.Rok !== rok) continue
        const zam = zamestnanci.find(z => z.ID === d.ZamID)
        if (!zam) continue

        if (!empMap.has(d.ZamID)) {
          empMap.set(d.ZamID, { ID: d.ZamID, Meno: zam.Meno, Priezvisko: zam.Priezvisko, TotalPreplatene: 0, DokladyCount: 0 })
        }
        const row = empMap.get(d.ZamID)
        row.TotalPreplatene = round2(row.TotalPreplatene + toNumber(d.Preplatene))
        row.DokladyCount++
      }

      return Array.from(empMap.values())
        .filter(r => r.TotalPreplatene > 0)
        .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk'))
    }

    case 'get_monthly_doklady_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = Number(args.rok)
      const mesiac = Number(args.mesiac)

      const empMap = new Map()
      for (const d of doklady) {
        if (d.Rok !== rok) continue
        // Parse month from Datum (DD.MM.YYYY or YYYY-MM-DD)
        const datum = d.Datum || ''
        let docMonth = null
        const ddmmMatch = datum.match(/^\d{1,2}\.(\d{1,2})\.\d{4}$/)
        if (ddmmMatch) docMonth = Number.parseInt(ddmmMatch[1], 10)
        const isoMatch = datum.match(/^\d{4}-(\d{2})-\d{2}$/)
        if (isoMatch) docMonth = Number.parseInt(isoMatch[1], 10)

        if (docMonth !== mesiac) continue

        const zam = zamestnanci.find(z => z.ID === d.ZamID)
        if (!zam) continue

        if (!empMap.has(d.ZamID)) {
          empMap.set(d.ZamID, { ID: d.ZamID, Meno: zam.Meno, Priezvisko: zam.Priezvisko, TotalPreplatene: 0, DokladyCount: 0 })
        }
        const row = empMap.get(d.ZamID)
        row.TotalPreplatene = round2(row.TotalPreplatene + toNumber(d.Preplatene))
        row.DokladyCount++
      }

      return Array.from(empMap.values())
        .filter(r => r.TotalPreplatene > 0)
        .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk'))
    }

    case 'get_monthly_sport_report': {
      if (!initialized) throw 'Database not initialized'
      const rok = Number(args.rok)
      const mesiac = Number(args.mesiac)

      const empMap = new Map()
      for (const d of sportDoklady) {
        if (d.Rok !== rok) continue
        const datum = d.Datum || ''
        let docMonth = null
        const ddmmMatch = datum.match(/^\d{1,2}\.(\d{1,2})\.\d{4}$/)
        if (ddmmMatch) docMonth = Number.parseInt(ddmmMatch[1], 10)
        const isoMatch = datum.match(/^\d{4}-(\d{2})-\d{2}$/)
        if (isoMatch) docMonth = Number.parseInt(isoMatch[1], 10)

        if (docMonth !== mesiac) continue

        const zam = zamestnanci.find(z => z.ID === d.ZamID)
        if (!zam) continue

        if (!empMap.has(d.ZamID)) {
          empMap.set(d.ZamID, { ID: d.ZamID, Meno: zam.Meno, Priezvisko: zam.Priezvisko, TotalPreplatene: 0, DokladyCount: 0 })
        }
        const row = empMap.get(d.ZamID)
        row.TotalPreplatene = round2(row.TotalPreplatene + toNumber(d.Preplatene))
        row.DokladyCount++
      }

      return Array.from(empMap.values())
        .filter(r => r.TotalPreplatene > 0)
        .sort((a, b) => a.Priezvisko.localeCompare(b.Priezvisko, 'sk'))
    }

    case 'add_zamestnanec': {
      if (!initialized) throw 'Database not initialized'

      const meno = normalizeString(args.meno)
      const priezvisko = normalizeString(args.priezvisko)

      if (!meno || !priezvisko) throw 'Missing fields'

      const exists = zamestnanci.some(
        z => z.Meno.toLowerCase() === meno.toLowerCase() && z.Priezvisko.toLowerCase() === priezvisko.toLowerCase()
      )
      if (exists) throw 'QueryReturned'

      const newEmp = { ID: nextEmployeeId++, Meno: meno, Priezvisko: priezvisko }
      zamestnanci.push(newEmp)
      return null
    }

    case 'remove_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const idx = zamestnanci.findIndex(z => z.ID === id)
      if (idx >= 0) zamestnanci.splice(idx, 1)
      return null
    }

    case 'edit_zamestnanec': {
      if (!initialized) throw 'Database not initialized'
      const id = Number(args.id)
      const target = zamestnanci.find(z => z.ID === id)
      if (!target) throw 'Not found'
      target.Meno = normalizeString(args.meno)
      target.Priezvisko = normalizeString(args.priezvisko)
      return null
    }

    default:
      throw `E2E mock: unsupported command ${command}`
  }
}
