/**
 * Seed script to generate example data for screenshots
 *
 * HOW TO USE:
 * 1. Run the app with `bun run tauri:dev` (or `npm run tauri:dev`)
 * 2. Open browser DevTools (F12 or right-click -> Inspect)
 * 3. Go to Console tab
 * 4. Copy and paste the code below (from the `// --- START ---` to `// --- END ---`)
 * 5. Press Enter
 * 6. After it completes, refresh the app
 */

// --- START ---
(async function seedData() {
  const invoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke
  if (!invoke) {
    console.error('Tauri invoke API is not available in this context.')
    return
  }

  console.log('🌱 Seeding example data...')

  const employees = [
    { meno: 'Ján', priezvisko: 'Novák' },
    { meno: 'Mária', priezvisko: 'Kováčová' },
    { meno: 'Peter', priezvisko: 'Horváth' },
    { meno: 'Anna', priezvisko: 'Vargová' },
    { meno: 'Tomáš', priezvisko: 'Szabó' },
    { meno: 'Eva', priezvisko: 'Molnárová' }
  ]

  console.log('Adding employees...')
  for (const emp of employees) {
    try {
      await invoke('add_zamestnanec', emp)
      console.log('  ✓', emp.meno, emp.priezvisko)
    } catch (e) { console.log('  ✗', emp.meno, emp.priezvisko, e) }
  }

  const zamestnanci = await invoke('get_zamestnanci')
  console.log('Found', zamestnanci.length, 'employees')

  console.log('\nAdding recreation vouchers...')
  const rekreacneDoklady = [
    { zamMeno: 'Ján Novák', suma: 800, datum: '2025-07-15', schvalene: 'Schválené', poznamka: 'Chorvátsko - Makarská' },
    { zamMeno: 'Mária Kováčová', suma: 1200, datum: '2025-08-01', schvalene: 'Schválené', poznamka: 'Taliansko - Rimini' },
    { zamMeno: 'Mária Kováčová', suma: 450, datum: '2025-12-20', schvalene: 'Čakajúce', poznamka: 'Rakúsko - Viedeň' },
    { zamMeno: 'Peter Horváth', suma: 650, datum: '2025-06-10', schvalene: 'Schválené', poznamka: 'Grécko - Kréta' },
    { zamMeno: 'Anna Vargová', suma: 500, datum: '2025-09-05', schvalene: 'Schválené', poznamka: 'Slovensko - Tatry' },
    { zamMeno: 'Anna Vargová', suma: 350, datum: '2025-11-15', schvalene: 'Čakajúce', poznamka: 'Česko - Praha' },
    { zamMeno: 'Tomáš Szabó', suma: 950, datum: '2025-07-20', schvalene: 'Schválené', poznamka: 'Španielsko - Barcelona' },
    { zamMeno: 'Eva Molnárová', suma: 400, datum: '2025-10-01', schvalene: 'Čakajúce', poznamka: 'Maďarsko - Budapešť' }
  ]

  for (const dok of rekreacneDoklady) {
    const zam = zamestnanci.find(z => (z.Meno + ' ' + z.Priezvisko) === dok.zamMeno)
    if (!zam) continue
    try {
      await invoke('add_doklad', {
        suma: dok.suma,
        datum: dok.datum,
        schvalene: dok.schvalene,
        poznamka: dok.poznamka,
        rok: 2025,
        zamId: zam.ID
      })
      console.log('  ✓', dok.zamMeno + ':', dok.suma + '€')
    } catch (e) { console.log('  ✗', dok.zamMeno, e) }
  }

  console.log('\nAdding sport vouchers...')
  const sportDoklady = [
    { zamMeno: 'Ján Novák', suma: 200, datum: '2025-09-01', schvalene: 'Schválené', poznamka: 'Plavecký kurz', dietaMeno: 'Jakub', dietaPriezvisko: 'Novák', dietaDatumNarodenia: '2015-03-15', organizaciaNazov: 'Plavecká škola Delfín', obdobieOd: '2025-09-01', obdobieDo: '2025-12-31' },
    { zamMeno: 'Ján Novák', suma: 150, datum: '2025-10-15', schvalene: 'Čakajúce', poznamka: 'Futbal', dietaMeno: 'Jakub', dietaPriezvisko: 'Novák', dietaDatumNarodenia: '2015-03-15', organizaciaNazov: 'FK Slovan mládež', obdobieOd: '2025-08-01', obdobieDo: '2026-06-30' },
    { zamMeno: 'Mária Kováčová', suma: 180, datum: '2025-09-10', schvalene: 'Schválené', poznamka: 'Gymnastika', dietaMeno: 'Zuzana', dietaPriezvisko: 'Kováčová', dietaDatumNarodenia: '2016-07-22', organizaciaNazov: 'Gymnastický klub', obdobieOd: '2025-09-01', obdobieDo: '2025-12-31' },
    { zamMeno: 'Peter Horváth', suma: 250, datum: '2025-08-20', schvalene: 'Schválené', poznamka: 'Hokej', dietaMeno: 'Martin', dietaPriezvisko: 'Horváth', dietaDatumNarodenia: '2014-11-30', organizaciaNazov: 'HC Junior Academy', obdobieOd: '2025-08-01', obdobieDo: '2026-04-30' },
    { zamMeno: 'Peter Horváth', suma: 120, datum: '2025-11-01', schvalene: 'Čakajúce', poznamka: 'Tenis', dietaMeno: 'Lucia', dietaPriezvisko: 'Horváthová', dietaDatumNarodenia: '2017-05-10', organizaciaNazov: 'Tennis Academy', obdobieOd: '2025-10-01', obdobieDo: '2026-03-31' },
    { zamMeno: 'Anna Vargová', suma: 300, datum: '2025-07-01', schvalene: 'Schválené', poznamka: 'Letný tábor', dietaMeno: 'Adam', dietaPriezvisko: 'Varga', dietaDatumNarodenia: '2013-02-14', organizaciaNazov: 'Športový tábor', obdobieOd: '2025-07-01', obdobieDo: '2025-07-14' },
    { zamMeno: 'Tomáš Szabó', suma: 220, datum: '2025-09-15', schvalene: 'Schválené', poznamka: 'Karate', dietaMeno: 'Nina', dietaPriezvisko: 'Szabóová', dietaDatumNarodenia: '2016-09-08', organizaciaNazov: 'Karate klub', obdobieOd: '2025-09-01', obdobieDo: '2026-06-30' }
  ]

  for (const dok of sportDoklady) {
    const zam = zamestnanci.find(z => (z.Meno + ' ' + z.Priezvisko) === dok.zamMeno)
    if (!zam) continue
    try {
      await invoke('add_sport_doklad', {
        suma: dok.suma,
        datum: dok.datum,
        schvalene: dok.schvalene,
        poznamka: dok.poznamka,
        rok: 2025,
        zamId: zam.ID,
        dietaMeno: dok.dietaMeno,
        dietaPriezvisko: dok.dietaPriezvisko,
        dietaDatumNarodenia: dok.dietaDatumNarodenia,
        organizaciaNazov: dok.organizaciaNazov,
        obdobieOd: dok.obdobieOd,
        obdobieDo: dok.obdobieDo,
        clenstvo6m: 1,
        trvalyPobytSr: 1
      })
      console.log('  ✓', dok.zamMeno + ':', dok.dietaMeno, '-', dok.organizaciaNazov)
    } catch (e) { console.log('  ✗', dok.zamMeno, e) }
  }

  console.log('\n✅ Done! Refresh the app to see the data.')
})()
// --- END ---
