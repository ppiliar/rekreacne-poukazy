import { test, expect, type Page } from '@playwright/test'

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

async function selectDropdownOption(page: Page, dropdownId: string, optionText: string): Promise<void> {
  const byId = page.locator(dropdownId)
  if (await byId.count()) {
    await byId.click()
  } else {
    // Fallback: click first combobox on the form.
    await page.getByRole('combobox').first().click()
  }

  const roleOption = page.getByRole('option', { name: optionText })
  if (await roleOption.count()) {
    await roleOption.first().click()
    return
  }

  const panel = page.locator('.p-dropdown-panel:visible, .p-overlay:visible, .p-overlay-content:visible').first()
  if (await panel.count()) {
    await panel.getByText(optionText, { exact: true }).first().click()
    return
  }

  // Last-resort fallback.
  await page.locator('.p-dropdown-item', { hasText: optionText }).first().click()
}

test('theme toggle updates html attribute', async ({ page }) => {
  await page.goto('/')

  const html = page.locator('html')
  const toggleBtn = page.getByRole('button', { name: /režim/i }).first()

  const before = await html.getAttribute('data-theme')
  const expectedAfterFirstClick = before === 'dark' ? null : 'dark'

  await toggleBtn.click()
  await expect(html).toHaveAttribute('data-theme', expectedAfterFirstClick ?? '')
    .catch(async () => {
      const actual = await html.getAttribute('data-theme')
      expect(actual).toBe(expectedAfterFirstClick)
    })

  expect(await html.getAttribute('data-theme')).toBe(expectedAfterFirstClick)

  await toggleBtn.click()
  expect(await html.getAttribute('data-theme')).toBe(before)
})

test('add employee then delete employee', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()

  await page.getByLabel('Meno').fill('Test')
  await page.getByLabel('Priezvisko').fill('Používateľ')

  await page.getByRole('button', { name: 'Pridať' }).click()

  // Name and surname are rendered in separate columns/cells.
  await expect(page.getByText('Používateľ')).toBeVisible()

  // Click the trash icon button in the row actions.
  const row = page.locator('tr', { hasText: 'Používateľ' })
  await row.locator('.row-actions button').last().click()

  await page.getByRole('button', { name: 'Áno' }).click()

  await expect(page.getByText('Používateľ')).toHaveCount(0)
})

test('doklady remaining is correct across multiple approved entries', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByLabel('Meno').fill('E2E')
  await page.getByLabel('Priezvisko').fill('Doklady')
  await page.getByRole('button', { name: 'Pridať' }).click()

  const employeeRow = page.locator('tr', { hasText: 'Doklady' })
  await expect(employeeRow).toBeVisible()
  // Row actions: [doklady, sport, edit, delete]
  await employeeRow.locator('.row-actions button').nth(0).click()

  const main = page.locator('main')

  const addDokladApproved = async (suma: number, poznamka: string): Promise<void> => {
    await page.getByRole('button', { name: 'Pridať doklad' }).click()
    await page.locator('#suma input, input#suma').first().fill(String(suma))
    await page.locator('#poznamka').fill(poznamka)
    await selectDropdownOption(page, '#schvalene', 'Schválené')
    await page.getByRole('button', { name: 'Pridať' }).click()
  }

  // 1) 100 => 55.00 preplatené, remaining 220.00
  await addDokladApproved(100, 'E2E Doklad 1')
  await expect(main.getByText('E2E Doklad 1')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(55, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(220, 2)

  // 2) 200 => +110.00, remaining 110.00
  await addDokladApproved(200, 'E2E Doklad 2')
  await expect(main.getByText('E2E Doklad 2')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(165, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(110, 2)

  // 3) 1000 => requested 550 but capped by remaining 110 => total 275, remaining 0
  await addDokladApproved(1000, 'E2E Doklad 3')
  await expect(main.getByText('E2E Doklad 3')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(0, 2)

  // Cleanup
  for (const note of ['E2E Doklad 1', 'E2E Doklad 2', 'E2E Doklad 3']) {
    const row = main.locator('tr', { hasText: note })
    await row.locator('.row-actions button').last().click()
    await page.getByRole('button', { name: 'Áno' }).click()
    await expect(main.getByText(note)).toHaveCount(0)
  }
})

test('sport doklady remaining is correct across multiple approved entries', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByLabel('Meno').fill('E2E')
  await page.getByLabel('Priezvisko').fill('Sport')
  await page.getByRole('button', { name: 'Pridať' }).click()

  const employeeRow = page.locator('tr', { hasText: 'Sport' })
  await expect(employeeRow).toBeVisible()
  // Row actions: [doklady, sport, edit, delete]
  await employeeRow.locator('.row-actions button').nth(1).click()

  const main = page.locator('main')

  const addSportDokladApproved = async (suma: number, poznamka: string, dietaMeno: string): Promise<void> => {
    await page.getByRole('button', { name: 'Pridať doklad' }).click()

    await page.locator('#dieta_meno').fill(dietaMeno)
    await page.locator('#dieta_priezvisko').fill('Tester')
    await page.locator('#organizacia').fill('Klub')
    await page.locator('#suma input, input#suma').first().fill(String(suma))
    await page.locator('#poznamka').fill(poznamka)

    await selectDropdownOption(page, '#schvalene', 'Schválené')

    await page.getByRole('button', { name: 'Pridať' }).click()
  }

  // 1) 100 => 55 approved, remaining 220
  await addSportDokladApproved(100, 'E2E Sport 1', 'Janko1')
  await expect(main.getByText('E2E Sport 1')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(55, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(220, 2)

  // 2) 200 => +110 approved, remaining 110
  await addSportDokladApproved(200, 'E2E Sport 2', 'Janko2')
  await expect(main.getByText('E2E Sport 2')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(165, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(110, 2)

  // 3) 1000 => capped by remaining 110 => total 275, remaining 0
  await addSportDokladApproved(1000, 'E2E Sport 3', 'Janko3')
  await expect(main.getByText('E2E Sport 3')).toBeVisible()
  await expect.poll(() => getDashboardValue(page, 'Celkovo preplatené (schválené):')).toBeCloseTo(275, 2)
  await expect.poll(() => getDashboardValue(page, 'Možné preplatiť:')).toBeCloseTo(0, 2)

  // Cleanup
  for (const note of ['E2E Sport 1', 'E2E Sport 2', 'E2E Sport 3']) {
    const row = main.locator('tr', { hasText: note })
    await row.locator('.row-actions button').last().click()
    await page.getByRole('button', { name: 'Áno' }).click()
    await expect(main.getByText(note)).toHaveCount(0)
  }
})

test('archive preserves vouchers and report totals and supports restore', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Pridať zamestnanca' }).click()
  await page.getByLabel('Meno').fill('Archiv')
  await page.getByLabel('Priezvisko').fill('Tester')
  await page.getByRole('button', { name: 'Pridať' }).click()

  const row = page.locator('tr', { hasText: 'Tester' })
  await row.locator('.row-actions button').nth(0).click()

  await page.getByRole('button', { name: 'Pridať doklad' }).click()
  await page.locator('#suma input, input#suma').first().fill('100')
  await page.locator('#poznamka').fill('Archived Voucher')
  await selectDropdownOption(page, '#schvalene', 'Schválené')
  await page.getByRole('button', { name: 'Pridať' }).click()
  await expect(page.locator('main').getByText('Archived Voucher')).toBeVisible()

  await page.getByRole('button', { name: 'Späť' }).click()

  // Employee with vouchers cannot be deleted, only archived
  const rowWithVoucher = page.locator('tr', { hasText: 'Tester' })
  await expect(rowWithVoucher.getByRole('button', { name: 'Odstrániť zamestnanca' })).toHaveCount(0)
  await rowWithVoucher.getByRole('button', { name: 'Archivovať zamestnanca' }).click()
  await page.getByRole('button', { name: 'Archivovať' }).click()

  // Hidden from active list, present in archived filter
  await expect(page.locator('tr', { hasText: 'Tester' })).toHaveCount(0)
  await page.getByRole('button', { name: /Archivovaní/ }).click()
  await expect(page.locator('tr', { hasText: 'Tester' })).toBeVisible()

  // Report still includes the archived employee's paid voucher
  await page.getByRole('button', { name: 'Reporty' }).click()
  await expect(page.locator('main')).toContainText('Tester')
  await expect(page.locator('main')).toContainText('55,00 €')

  // Restore employee and verify voucher is intact
  await page.getByRole('button', { name: 'Späť' }).click()
  await page.getByRole('button', { name: /Archivovaní/ }).click()
  await page.locator('tr', { hasText: 'Tester' }).getByRole('button', { name: 'Obnoviť zamestnanca' }).click()

  await page.getByRole('button', { name: /Aktívni/ }).click()
  const restoredRow = page.locator('tr', { hasText: 'Tester' })
  await expect(restoredRow).toBeVisible()
  await restoredRow.locator('.row-actions button').nth(0).click()
  await expect(page.locator('main').getByText('Archived Voucher')).toBeVisible()
})
