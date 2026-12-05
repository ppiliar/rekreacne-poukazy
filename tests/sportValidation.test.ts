import { describe, expect, test } from 'vitest'
import { getSportEligibilityWarnings, validateSportStructure } from '../src/utils/sportValidation'

describe('sportValidation', () => {
  test('validateSportStructure blocks invalid suma, rok, and period ordering', () => {
    expect(validateSportStructure({ suma: 0, rok: 2025 })).toBeTruthy()
    expect(validateSportStructure({ suma: 100, rok: 1800 })).toBeTruthy()
    expect(
      validateSportStructure({
        suma: 100,
        rok: 2025,
        obdobieOd: new Date(2025, 6, 1),
        obdobieDo: new Date(2025, 0, 1)
      })
    ).toBeTruthy()

    expect(
      validateSportStructure({
        suma: 100,
        rok: 2025,
        obdobieOd: new Date(2025, 0, 1),
        obdobieDo: new Date(2025, 6, 1)
      })
    ).toBe(null)
  })

  test('getSportEligibilityWarnings reports unmet age, membership, and residence criteria', () => {
    const warnings = getSportEligibilityWarnings({
      rok: 2025,
      dietaDatumNarodenia: new Date(2005, 0, 1),
      clenstvo6m: false,
      trvalyPobytSR: false
    })
    expect(warnings).toHaveLength(3)

    const ok = getSportEligibilityWarnings({
      rok: 2025,
      dietaDatumNarodenia: new Date(2015, 0, 1),
      clenstvo6m: true,
      trvalyPobytSR: true
    })
    expect(ok).toHaveLength(0)
  })
})
