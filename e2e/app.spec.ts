import { test, expect, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

function parseSkDecimal(text: string | null | undefined): number {
  const raw = String(text ?? '').trim()
  if (!raw) return 0
  const normalized = raw.replace(/[\s\u00A0]/g, '').replace(',', '.')
  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

async function getDashboardValue(page: Page, labelText: string): Promise<number> {
  const statRow = page.locator('main .dashboard .stat-row', { hasText: labelText })
  const valueText = await statRow.locator('.value').innerText()
  return parseSkDecimal(valueText)
}

async function selectOption(page: Page, triggerSelector: string, optionText: string): Promise<void> {
  await page.locator(triggerSelector).click()
  await page.getByRole('option', { name: optionText, exact: true }).click()
}

async function addEmployee(page: Page, meno: string, priezvisko: string): Promise<void> {
  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByLabel(/Meno/).fill(meno)
  await page.getByLabel(/Priezvisko/).fill(priezvisko)
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main tbody tr', { hasText: priezvisko })).toBeVisible()
}

test('theme toggle updates html data-theme attribute', async ({ page }) => {
  await page.goto('/')

  const html = page.locator('html')
  const toggleBtn = page.getByRole('button', { name: /režim/i }).first()

  const before = await html.getAttribute('data-theme')
  const expectedAfterFirstClick = before === 'dark' ? null : 'dark'

  await toggleBtn.click()
  await expect.poll(() => html.getAttribute('data-theme')).toBe(expectedAfterFirstClick)

  await toggleBtn.click()
  await expect.poll(() => html.getAttribute('data-theme')).toBe(before)
})

test('employee add, edit, validation, unsaved-changes guard, and delete', async ({ page }) => {
  await page.goto('/')

  // Validation on empty form + unsaved-changes guard on dirty form
  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.getByText('Zadajte meno')).toBeVisible()

  await page.getByLabel(/Meno/).fill('Dočasný')
  await page.getByRole('button', { name: 'Späť' }).click()
  await expect(page.getByRole('alertdialog').getByRole('heading', { name: 'Neuložené zmeny' })).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Zostať' }).click()
  await expect(page.getByLabel(/Meno/)).toHaveValue('Dočasný')

  await page.getByLabel(/Priezvisko/).fill('Používateľ')
  await page.getByRole('button', { name: 'Pridať' }).click()

  const row = page.locator('main tbody tr', { hasText: 'Používateľ' })
  await expect(row).toBeVisible()

  // Edit employee via accessible action button
  await row.getByRole('button', { name: 'Upraviť zamestnanca' }).click()
  await expect(page.getByLabel(/Meno/)).toHaveValue('Dočasný')
  await page.getByLabel(/Meno/).fill('Upravený')
  await page.getByRole('button', { name: 'Uložiť' }).click()

  const updatedRow = page.locator('main tbody tr', { hasText: 'Upravený' })
  await expect(updatedRow).toBeVisible()

  // Delete employee
  await updatedRow.getByRole('button', { name: 'Odstrániť zamestnanca' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Odstrániť' }).click()
  await expect(page.locator('main tbody tr', { hasText: 'Upravený' })).toHaveCount(0)
})

test('doklady cap, quick-approve, edit, and sibling recalculation after delete', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto('/')
  await addEmployee(page, 'E2E', 'Doklady')

  const employeeRow = page.locator('main tbody tr', { hasText: 'Doklady' })
  await employeeRow.getByRole('button', { name: 'Rekreačné doklady' }).click()
  const main = page.locator('main')

  const addDoklad = async (
    suma: number,
    poznamka: string,
    datum: string,
    status: 'Schválené' | 'Čakajúce'
  ): Promise<void> => {
    await page.getByRole('button', { name: 'Pridať doklad' }).click()
    await page.locator('#suma-input').fill(String(suma))
    if (datum) {
      await page.locator('#datum-input').fill(datum)
    }
    await page.locator('#poznamka').fill(poznamka)
    await selectOption(page, '#schvalene', status)
    await page.getByRole('button', { name: 'Pridať' }).click()
  }

  // Validation: Schválené without date is blocked
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#suma-input').fill('100')
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main .field-error', { hasText: /povinné vyplniť dátum/ })).toBeVisible()
  await page.getByRole('button', { name: 'Späť' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Odísť' }).click()

  // 1) Pending 100 € -> quick approve -> 55 € approved, remaining 220 €
  await addDoklad(100, 'E2E Doklad 1', `10.01.${year}`, 'Čakajúce')
  await expect(main.getByText('E2E Doklad 1')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(0, 2)

  const doc1Row = main.locator('tbody tr', { hasText: 'E2E Doklad 1' })
  await doc1Row.getByRole('button', { name: 'Schváliť doklad' }).click()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(55, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(220, 2)

  // 2) 200 € approved => +110 €, remaining 110 €
  await addDoklad(200, 'E2E Doklad 2', `15.02.${year}`, 'Schválené')
  await expect(main.getByText('E2E Doklad 2')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(165, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(110, 2)

  // 3) 1000 € approved => capped at remaining 110 € => total 275 €, remaining 0 €
  await addDoklad(1000, 'E2E Doklad 3', `20.03.${year}`, 'Schválené')
  await expect(main.getByText('E2E Doklad 3')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(0, 2)

  // Delete Doklad 2 (110 €) => triggers sibling recalculation confirmation for capped Doklad 3 (110 -> 220)
  const doc2Row = main.locator('tbody tr', { hasText: 'E2E Doklad 2' })
  await doc2Row.getByRole('button', { name: 'Odstrániť doklad' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Odstrániť' }).click()
  await expect(page.getByRole('alertdialog').getByRole('heading', { name: 'Prepočítať zostávajúce doklady?' })).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Prepočítať' }).click()

  // After recalculating: Doklad 1 (55) + Doklad 3 (220) = 275 €
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)

  // Edit Doklad 1 note & verify persistence
  await main.locator('tbody tr', { hasText: 'E2E Doklad 1' }).getByRole('button', { name: 'Upraviť doklad' }).click()
  await page.locator('#poznamka').fill('E2E Doklad 1 Upravený')
  await page.getByRole('button', { name: 'Uložiť' }).click()
  await expect(main.getByText('E2E Doklad 1 Upravený')).toBeVisible()
})

test('sport doklady eligibility confirmation, child profile autofill, edit, and cap calculation', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto('/')
  await addEmployee(page, 'E2E', 'Sport')

  const employeeRow = page.locator('main tbody tr', { hasText: 'Sport' })
  await employeeRow.getByRole('button', { name: 'Športové doklady' }).click()
  const main = page.locator('main')

  // 1) Add first sport voucher with eligibility warning (clenstvo6m unchecked) -> confirm dialog required
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  // Untouched form hides eligibility alert initially
  await expect(page.locator('.eligibility-warning')).toHaveCount(0)

  await page.locator('#dieta_meno').fill('Janko')
  await page.locator('#dieta_priezvisko').fill('Tester')
  await page.locator('#dieta_datum-input').fill('15.05.2014')
  await page.locator('#organizacia').fill('ŠK Slovan')
  await page.locator('#suma-input').fill('100')
  await page.locator('#datum-input').fill(`10.02.${year}`)
  await page.locator('#poznamka').fill('E2E Sport 1')
  await selectOption(page, '#schvalene', 'Schválené')

  // Period validation: Od > Do blocked
  await page.locator('#obdobie_od-input').fill(`01.06.${year}`)
  await page.locator('#obdobie_do-input').fill(`01.01.${year}`)
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main .field-error', { hasText: /Obdobie od nesmie byť neskôr/ }).first()).toBeVisible()

  // Fix period -> triggers § 152b eligibility confirm dialog
  await page.locator('#obdobie_od-input').fill(`01.01.${year}`)
  await page.locator('#obdobie_do-input').fill(`01.06.${year}`)
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.getByRole('alertdialog').getByRole('heading', { name: 'Nesplnené zákonné podmienky (§ 152b)' })).toBeVisible()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Napriek tomu uložiť' }).click()

  await expect(main.getByText('E2E Sport 1')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(55, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(220, 2)

  // 2) Add second sport voucher using 1-click child profile autofill chip + check clenstvo6m -> no confirm dialog
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.getByRole('button', { name: 'Janko Tester – ŠK Slovan' }).click()
  await expect(page.locator('#dieta_meno')).toHaveValue('Janko')
  await expect(page.locator('#organizacia')).toHaveValue('ŠK Slovan')

  await page.locator('#clenstvo').click()
  await page.locator('#suma-input').fill('500')
  await page.locator('#datum-input').fill(`15.03.${year}`)
  await page.locator('#poznamka').fill('E2E Sport 2')
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()

  await expect(main.getByText('E2E Sport 2')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(0, 2)

  // Edit Sport 2 -> verify edit works cleanly without zamId drift
  await main.locator('tbody tr', { hasText: 'E2E Sport 2' }).getByRole('button', { name: 'Upraviť doklad' }).click()
  await page.locator('#poznamka').fill('E2E Sport 2 Upravený')
  await page.getByRole('button', { name: 'Uložiť' }).click()
  await expect(main.getByText('E2E Sport 2 Upravený')).toBeVisible()
})

test('archive enforces read-only vouchers, preserves reports, supports monthly report, Excel export, and drill-down', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto('/')
  await addEmployee(page, 'Archiv', 'Tester')

  const row = page.locator('main tbody tr', { hasText: 'Tester' })
  await row.getByRole('button', { name: 'Rekreačné doklady' }).click()

  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#suma-input').fill('100')
  await page.locator('#datum-input').fill(`15.04.${year}`)
  await page.locator('#poznamka').fill('Archived Voucher')
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main').getByText('Archived Voucher')).toBeVisible()

  await page.getByRole('button', { name: 'Späť' }).click()

  // Employee with vouchers cannot be deleted, only archived
  const rowWithVoucher = page.locator('main tbody tr', { hasText: 'Tester' })
  await expect(rowWithVoucher.getByRole('button', { name: 'Odstrániť zamestnanca' })).toHaveCount(0)
  await rowWithVoucher.getByRole('button', { name: 'Archivovať zamestnanca' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archivovať' }).click()

  // Hidden from active list, present in archived filter
  await expect(page.locator('main tbody tr', { hasText: 'Tester' })).toHaveCount(0)
  await selectOption(page, '#zamestnanci-status-filter', 'Archivovaní (1)')
  const archivedRow = page.locator('main tbody tr', { hasText: 'Tester' })
  await expect(archivedRow).toBeVisible()

  // Open archived employee's vouchers -> Add, Edit, Delete are ALL disabled
  await archivedRow.getByRole('button', { name: 'Rekreačné doklady' }).click()
  await expect(page.locator('main .archived-banner')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pridať doklad' })).toBeDisabled()
  const voucherRow = page.locator('main tbody tr', { hasText: 'Archived Voucher' })
  await expect(voucherRow.getByRole('button', { name: 'Upraviť doklad' })).toBeDisabled()
  await expect(voucherRow.getByRole('button', { name: 'Odstrániť doklad' })).toBeDisabled()

  // Go back and check Yearly + Monthly Reports + CSV export + Drill-down
  await page.getByRole('button', { name: 'Späť' }).click()
  await page.getByRole('button', { name: 'Reporty' }).click()
  await expect(page.locator('main')).toContainText('Tester')
  await expect(page.locator('main')).toContainText('55,00 €')

  await selectOption(page, '#report-period-type', 'Mesačný')
  await selectOption(page, '#report-mesiac', 'Apríl')
  await expect(page.locator('main')).toContainText('Tester')
  await expect(page.locator('main')).toContainText('55,00 €')

  // Excel export works via Rust command mock
  await page.getByRole('button', { name: 'Export Excel' }).click()
  await expect(page.locator('.ui-toast-desc', { hasText: 'Report bol exportovaný do Excelu.' })).toBeVisible()

  // Click report row -> drills down into employee's Doklady
  await page.locator('main tbody tr', { hasText: 'Tester' }).click()
  await expect(page.locator('main').getByText('Archived Voucher')).toBeVisible()

  // Restore employee directly from archived banner
  await page.getByRole('button', { name: 'Obnoviť zamestnanca' }).click()
  await expect(page.getByRole('button', { name: 'Pridať doklad' })).toBeEnabled()
  await expect(voucherRow.getByRole('button', { name: 'Upraviť doklad' })).toBeEnabled()
})

test('shared year persists across Rekreačné ↔ Športové and backup/restore flow works', async ({ page }) => {
  const prevYear = new Date().getFullYear() - 1
  await page.goto('/')
  await addEmployee(page, 'Záloha', 'Kováč')

  // Export backup with Kováč present
  await page.getByRole('button', { name: 'Záloha' }).click()
  await page.getByRole('menuitem', { name: 'Exportovať zálohu' }).click()
  await expect(page.locator('.ui-toast-desc', { hasText: 'Záloha databázy bola exportovaná' })).toBeVisible()

  // Add voucher in previous year and verify switching to Športové keeps previous year
  const row = page.locator('main tbody tr', { hasText: 'Kováč' })
  await row.getByRole('button', { name: 'Rekreačné doklady' }).click()
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#rok-input').fill(String(prevYear))
  await page.locator('#suma-input').fill('100')
  await page.locator('#datum-input').fill(`12.05.${prevYear}`)
  await page.locator('#poznamka').fill('Minulý rok')
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()

  // Returns directly to prevYear showing the saved voucher
  await expect(page.locator('main').getByText('Minulý rok')).toBeVisible()
  await expect(page.locator('#rok-filter')).toContainText(String(prevYear))

  // Toggle to Športové keeps prevYear selected (shared employee scope)
  await page.getByRole('button', { name: 'Športové' }).click()
  await expect(page.locator('#sport-rok-filter')).toContainText(String(prevYear))

  // Return home: prior-year voucher does not increment current-year Doklady column, yet Archive is still enforced
  await page.getByRole('button', { name: 'Späť' }).click()
  const kovacRow = page.locator('main tbody tr', { hasText: 'Kováč' })
  await expect(kovacRow.locator('td').nth(3)).toHaveText('0')
  await expect(kovacRow.getByRole('button', { name: 'Archivovať zamestnanca' })).toBeVisible()
  await expect(kovacRow.getByRole('button', { name: 'Odstrániť zamestnanca' })).toHaveCount(0)

  // Add a second employee, then restore backup -> second employee disappears
  await addEmployee(page, 'Nový', 'PoZalohe')
  await expect(page.locator('main tbody tr', { hasText: 'PoZalohe' })).toBeVisible()

  await page.getByRole('button', { name: 'Záloha' }).click()
  await page.getByRole('menuitem', { name: 'Obnoviť zo zálohy' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Obnoviť' }).click()
  await expect(page.locator('.ui-toast-desc', { hasText: 'Databáza bola obnovená zo zálohy' })).toBeVisible()
  await expect(page.locator('main tbody tr', { hasText: 'Kováč' })).toBeVisible()
  await expect(page.locator('main tbody tr', { hasText: 'PoZalohe' })).toHaveCount(0)
})

test('mass employee import modal downloads template, previews duplicates/sheets, and imports valid employees', async ({ page }) => {
  await page.goto('/')
  await addEmployee(page, 'Existujúci', 'Zamestnanec')

  // Open mass import modal
  await page.getByRole('button', { name: 'Importovať' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Hromadný import zamestnancov' })).toBeVisible()

  // Download .xlsx template
  await dialog.getByRole('button', { name: 'Stiahnuť šablónu (.xlsx)' }).click()
  await expect(page.locator('.ui-toast-desc', { hasText: 'sablona_zamestnanci.xlsx' })).toBeVisible()

  // Pick file -> verify preview summary & badges (2 valid: Mária Kováčová, Tomáš Horváth; 2 duplicates: in-file + active; 1 invalid)
  await dialog.getByRole('button', { name: 'Vybrať súbor' }).click()
  await expect(dialog.getByText('zamestnanci_import.xlsx')).toBeVisible()
  await expect(dialog.getByText('Na import: 2')).toBeVisible()
  await expect(dialog.getByText('Duplicitní: 2')).toBeVisible()
  await expect(dialog.getByText('Chybné: 1')).toBeVisible()

  // Filter tabs work
  await dialog.getByRole('button', { name: 'Na import (2)' }).click()
  await expect(dialog.locator('tbody tr')).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Preskočené (3)' }).click()
  await expect(dialog.locator('tbody tr')).toHaveCount(3)
  await dialog.getByRole('button', { name: 'Všetky (5)' }).click()

  // Switch sheet to Brigádnici and back to Zamestnanci
  await selectOption(page, '#import-sheet-select', 'Brigádnici')
  await expect(dialog.getByText('Filip')).toBeVisible()
  await expect(dialog.getByText('Zuzana')).toBeVisible()
  await selectOption(page, '#import-sheet-select', 'Zamestnanci')
  await expect(dialog.getByText('Kováčová').first()).toBeVisible()

  // Commit import -> toast + employees appear in main table
  await dialog.getByRole('button', { name: 'Importovať (2)' }).click()
  await expect(page.locator('.ui-toast-desc', { hasText: 'Importovaných: 2 zamestnanci' })).toBeVisible()
  await expect(page.locator('main tbody tr', { hasText: 'Kováčová' })).toBeVisible()
  await expect(page.locator('main tbody tr', { hasText: 'Horváth' })).toBeVisible()
})

test('Employees year selector, year propagation to Doklady, and Čakajúce filter toggle work end-to-end', async ({ page }) => {
  const currentYear = new Date().getFullYear()
  const prevYear = currentYear - 1

  await page.goto('/')
  await addEmployee(page, 'Ján', 'Čakajúci')
  await addEmployee(page, 'Peter', 'BezDokladov')

  // Add a pending (Čakajúce) voucher in prevYear for Čakajúci
  const targetRow = page.locator('main tbody tr', { hasText: 'Čakajúci' })
  await targetRow.getByRole('button', { name: 'Rekreačné doklady' }).click()
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#rok-input').fill(String(prevYear))
  await page.locator('#suma-input').fill('120')
  await page.locator('#datum-input').fill(`15.06.${prevYear}`)
  await page.locator('#poznamka').fill('Čakajúci minuloročný')
  await selectOption(page, '#schvalene', 'Čakajúce')
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main').getByText('Čakajúci minuloročný')).toBeVisible()

  // Return to Employees: current-year column shows 0 (no celkom sub-label, no prior-year banner)
  await page.getByRole('button', { name: 'Späť' }).click()
  await expect(page.locator('main .pending-years-banner')).toHaveCount(0)
  const cakajuciRow = page.locator('main tbody tr', { hasText: 'Čakajúci' })
  await expect(cakajuciRow.locator('td').nth(3)).toHaveText('0')

  // Switch toolbar year selector to prevYear -> shows 1 + 1 čak., and Len čakajúce filters rows
  await selectOption(page, '#zamestnanci-rok-filter', String(prevYear))
  await expect(page.locator('#zamestnanci-rok-filter')).toContainText(String(prevYear))
  await expect(cakajuciRow.locator('td').nth(3)).toContainText('1')
  await expect(cakajuciRow.locator('td').nth(3)).toContainText('1 čak.')

  const pendingToggle = page.getByRole('button', { name: 'Len čakajúce 1' })
  await pendingToggle.click()
  await expect(pendingToggle).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('main tbody tr', { hasText: 'Čakajúci' })).toBeVisible()
  await expect(page.locator('main tbody tr', { hasText: 'BezDokladov' })).toHaveCount(0)

  // Clicking employee row propagates prevYear directly into Doklady view
  await page.locator('main tbody tr', { hasText: 'Čakajúci' }).click()
  await expect(page.locator('#rok-filter')).toContainText(String(prevYear))
  await expect(page.locator('main').getByText('Čakajúci minuloročný')).toBeVisible()

  // Returning to Employees preserves prevYear and active Len čakajúce filter; toggling off restores BezDokladov
  await page.getByRole('button', { name: 'Späť' }).click()
  await expect(page.locator('#zamestnanci-rok-filter')).toContainText(String(prevYear))
  await page.getByRole('button', { name: 'Len čakajúce 1' }).click()
  await expect(page.locator('main tbody tr', { hasText: 'BezDokladov' })).toBeVisible()

  // Switching back to currentYear shows calm "Len čakajúce" (0 pending) and empty state with Zobraziť všetkých reset
  await selectOption(page, '#zamestnanci-rok-filter', String(currentYear))
  await page.getByRole('button', { name: 'Len čakajúce', exact: true }).click()
  await expect(
    page.locator('main').getByText(`V roku ${currentYear} nie sú žiadni zamestnanci s čakajúcimi dokladmi.`)
  ).toBeVisible()
  await page.getByRole('button', { name: 'Zobraziť všetkých' }).click()
  await expect(page.locator('main tbody tr', { hasText: 'Čakajúci' })).toBeVisible()
})

test('part-time úväzok prorates annual cap to 137,50 € and warns on current-year recalculation when lowered', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto('/')

  // 1) Create a 50% part-time employee using the 50 % preset
  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByLabel(/Meno/).fill('Anna')
  await page.getByLabel(/Priezvisko/).fill('Polovičná')
  await page.getByRole('button', { name: '50 %' }).click()
  await expect(page.locator('.uvazok-limit-hint')).toContainText('137,50 €')
  await page.getByRole('button', { name: 'Pridať' }).click()

  // Employees table shows 50 % badge and prorated 137,50 € cap
  const partRow = page.locator('main tbody tr', { hasText: 'Polovičná' })
  await expect(partRow.locator('.uvazok-badge')).toHaveText('50 %')
  await expect(partRow).toContainText('137,50 €')

  // Open Rekreačné vouchers -> add 400 € approved voucher -> capped at 137,50 €
  await partRow.getByRole('button', { name: 'Rekreačné doklady' }).click()
  await expect(page.locator('main .uvazok-badge')).toHaveText('50 %')
  await expect(page.locator('main .progress')).toContainText('0,00 / 137,50 €')

  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await expect(page.locator('main')).toContainText(`Zostáva z limitu ${year}: 137,50 €`)
  await page.locator('#suma-input').fill('400')
  await expect(page.locator('#preplatene-input')).toHaveValue('137,50')
  await expect(page.locator('main')).toContainText('Krátené na zostávajúci limit 137,50 € (55 % by bolo 220,00 €)')
  await page.locator('#datum-input').fill(`10.03.${year}`)
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()

  await expect(page.locator('main .progress')).toContainText('137,50 / 137,50 €')
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(137.5, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(0, 2)

  // 2) Create a 100% employee with 275 € approved payout, then lower úväzok to 50 % -> confirm recalculation
  await page.getByRole('button', { name: 'Späť' }).click()
  await addEmployee(page, 'Ján', 'Znížený')
  const fullRow = page.locator('main tbody tr', { hasText: 'Znížený' })
  await fullRow.getByRole('button', { name: 'Rekreačné doklady' }).click()
  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#suma-input').fill('500')
  await page.locator('#datum-input').fill(`12.04.${year}`)
  await selectOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)

  await page.getByRole('button', { name: 'Späť' }).click()
  await page.locator('main tbody tr', { hasText: 'Znížený' }).getByRole('button', { name: 'Upraviť zamestnanca' }).click()
  await page.getByRole('button', { name: '50 %' }).click()
  await page.getByRole('button', { name: 'Uložiť' }).click()

  const recalcDialog = page.getByRole('alertdialog')
  await expect(recalcDialog).toContainText('275,00 € → 137,50 €')
  await recalcDialog.getByRole('button', { name: 'Prepočítať' }).click()

  const updatedRow = page.locator('main tbody tr', { hasText: 'Znížený' })
  await expect(updatedRow.locator('.uvazok-badge')).toHaveText('50 %')
  await expect(updatedRow).toContainText('137,50 €')
})

test('yearly report print layout preserves top and bottom margins on every page', async ({ page }) => {
  await page.goto('/?seed=1')

  await expect(page.locator('main tbody tr')).toHaveCount(50)

  await page.getByRole('button', { name: 'Reporty' }).click()

  const printRows = page.locator('.print-only .print-table tbody tr')
  await expect(printRows).toHaveCount(46) // 45 approved rows + Celkom row

  await page.emulateMedia({ media: 'print' })

  const printMetrics = await page.evaluate(() => {
    const printOnly = document.querySelector('.print-only')
    const frameHead = document.querySelector('.print-page-frame > thead')
    const frameFoot = document.querySelector('.print-page-frame > tfoot')
    const topSpacer = document.querySelector('.print-page-margin-top')
    const bottomSpacer = document.querySelector('.print-page-margin-bottom')

    if (!printOnly || !frameHead || !frameFoot || !topSpacer || !bottomSpacer) {
      return null
    }

    const printStyle = getComputedStyle(printOnly)
    const headStyle = getComputedStyle(frameHead)
    const footStyle = getComputedStyle(frameFoot)

    return {
      printDisplay: printStyle.display,
      paddingLeft: Number.parseFloat(printStyle.paddingLeft),
      paddingRight: Number.parseFloat(printStyle.paddingRight),
      headDisplay: headStyle.display,
      footDisplay: footStyle.display,
      topHeight: topSpacer.getBoundingClientRect().height,
      bottomHeight: bottomSpacer.getBoundingClientRect().height
    }
  })

  expect(printMetrics).not.toBeNull()
  expect(printMetrics!.printDisplay).toBe('block')
  expect(printMetrics!.paddingLeft).toBeGreaterThanOrEqual(45)
  expect(printMetrics!.paddingRight).toBeGreaterThanOrEqual(45)
  expect(printMetrics!.headDisplay).toBe('table-header-group')
  expect(printMetrics!.footDisplay).toBe('table-footer-group')
  expect(printMetrics!.topHeight).toBeGreaterThanOrEqual(40)
  expect(printMetrics!.bottomHeight).toBeGreaterThanOrEqual(40)

  const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true })
  const pdfDoc = await getDocument({ data: new Uint8Array(pdfBuffer), verbosity: 0 }).promise
  expect(pdfDoc.numPages).toBeGreaterThanOrEqual(2)

  // Verify every rendered PDF page preserves ~12mm (34pt) top/bottom and ~14mm (39.7pt) left margins
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const pdfPage = await pdfDoc.getPage(pageNum)
    const viewport = pdfPage.getViewport({ scale: 1 })
    const textContent = await pdfPage.getTextContent()

    const positionedItems = textContent.items.filter(
      (item): item is Extract<(typeof textContent.items)[number], { str: string }> =>
        'str' in item && item.str.trim().length > 0 && Array.isArray(item.transform)
    )
    expect(positionedItems.length).toBeGreaterThan(0)

    const minX = Math.min(...positionedItems.map(item => item.transform[4]))
    const minY = Math.min(...positionedItems.map(item => item.transform[5]))
    const maxTopY = Math.max(...positionedItems.map(item => item.transform[5] + (item.height || 0)))

    expect(minX).toBeGreaterThanOrEqual(34)
    expect(minY).toBeGreaterThanOrEqual(30)
    expect(maxTopY).toBeLessThanOrEqual(viewport.height - 30)

    if (pageNum === 2) {
      // Chromium PDF text runs can split around diacritics (e.g. "Po č et"), so compare without spaces
      const page2CompactText = positionedItems.map(item => item.str).join('').replace(/\s+/g, '')
      expect(page2CompactText).toContain('Priezvisko')
      expect(page2CompactText).toContain('Meno')
      expect(page2CompactText).toContain('Preplatené')
      expect(page2CompactText).toContain('Početdokladov')
    }
  }
})
