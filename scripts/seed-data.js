/**
 * Seed script to generate example data for local testing (including multi-page yearly reports)
 *
 * HOW TO USE (Tauri dev):
 * 1. Run the app with `npm run tauri:dev`
 * 2. Open browser DevTools (F12 or right-click -> Inspect)
 * 3. Go to Console tab
 * 4. Copy and paste the code below (from `// --- START ---` to `// --- END ---`)
 * 5. Press Enter
 * 6. After it completes, refresh the app
 *
 * TIP (Vite E2E mock mode without Tauri):
 * Run `npm run dev:e2e` and open `http://localhost:4173/?seed=1`
 */

// --- START ---
(async function seedData() {
  const invoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke
  if (!invoke) {
    console.error('Tauri invoke API is not available in this context. For `npm run dev:e2e`, open `/?seed=1` instead.')
    return
  }

  const currentYear = new Date().getFullYear()
  const prevYear = currentYear - 1

  const firstNames = [
    'Ján', 'Mária', 'Peter', 'Anna', 'Tomáš', 'Eva', 'Lukáš', 'Zuzana', 'Martin', 'Katarína',
    'Michal', 'Petra', 'Jakub', 'Lucia', 'Marek', 'Jana', 'Filip', 'Veronika', 'Ondrej', 'Simona',
    'Róbert', 'Monika', 'Patrik', 'Kristína', 'Adam'
  ]
  const lastNames = [
    'Novák', 'Kováčová', 'Horváth', 'Vargová', 'Szabó', 'Molnárová', 'Tóth', 'Kučerová', 'Bielik', 'Poláková',
    'Kráľ', 'Lukáčová', 'Urban', 'Bartošová', 'Dvořák', 'Šimková', 'Hudák', 'Farkašová', 'Mészáros', 'Kollárová',
    'Baláž', 'Oravcová', 'Gábor', 'Hrušková', 'Veselý'
  ]
  const destinations = [
    'Slovensko – Vysoké Tatry', 'Chorvátsko – Makarská', 'Taliansko – Rimini', 'Rakúsko – Alpy',
    'Grécko – Kréta', 'Česko – Praha', 'Slovensko – Liptov', 'Španielsko – Malaga',
    'Maďarsko – Hévíz', 'Slovensko – Bojnice'
  ]

  const employees = Array.from({ length: 50 }, (_, i) => {
    const meno = firstNames[i % firstNames.length]
    const baseLast = lastNames[i % lastNames.length]
    const suffix = i >= lastNames.length ? ` ${Math.floor(i / lastNames.length) + 1}` : ''
    const uvazokPercent = i % 10 === 4 ? 50 : i % 10 === 7 ? 75 : 100
    return { meno, priezvisko: `${baseLast}${suffix}`, uvazokPercent }
  })

  console.log(`🌱 Seeding ${employees.length} employees and vouchers for ${currentYear}...`)

  for (const emp of employees) {
    try {
      await invoke('add_zamestnanec', emp)
    } catch (e) {
      console.log('  ✗', emp.meno, emp.priezvisko, e)
    }
  }

  const zamestnanci = await invoke('get_zamestnanci')
  console.log('Found', zamestnanci.length, 'employees')

  for (let i = 0; i < employees.length; i++) {
    const emp = employees[i]
    const zam = zamestnanci.find(z => z.Meno === emp.meno && z.Priezvisko === emp.priezvisko)
    if (!zam) continue

    const month = String((i % 11) + 1).padStart(2, '0')
    const day = String(((i * 3) % 25) + 1).padStart(2, '0')
    const datum = `${currentYear}-${month}-${day}`
    const suma = 180 + (i % 7) * 65
    const schvalene = i % 9 === 8 ? 'Čakajúce' : 'Schválené'

    try {
      await invoke('add_doklad', {
        suma,
        datum,
        schvalene,
        poznamka: destinations[i % destinations.length],
        rok: currentYear,
        zamId: zam.ID
      })
    } catch (e) {
      console.log('  ✗ doklad', emp.meno, emp.priezvisko, e)
    }

    if (i % 3 === 0) {
      try {
        await invoke('add_sport_doklad', {
          suma: 160 + (i % 4) * 40,
          datum,
          schvalene: 'Schválené',
          poznamka: 'Športový krúžok',
          rok: currentYear,
          zamId: zam.ID,
          dietaMeno: 'Jakub',
          dietaPriezvisko: emp.priezvisko,
          dietaDatumNarodenia: `${currentYear - 10}-05-12`,
          organizaciaNazov: 'ŠK Mladosť',
          obdobieOd: `${currentYear}-01-01`,
          obdobieDo: `${currentYear}-06-30`,
          clenstvo6m: 1,
          trvalyPobytSr: 1
        })
      } catch (e) {
        console.log('  ✗ sport doklad', emp.meno, emp.priezvisko, e)
      }
    }

    if (i < 5) {
      try {
        await invoke('add_doklad', {
          suma: 300,
          datum: `${prevYear}-07-15`,
          schvalene: 'Schválené',
          poznamka: 'Archívny doklad z minulého roka',
          rok: prevYear,
          zamId: zam.ID
        })
      } catch (e) {
        console.log('  ✗ prev year doklad', emp.meno, emp.priezvisko, e)
      }
    }
  }

  console.log('✅ Done! Refresh the app to see the data.')
})()
// --- END ---
