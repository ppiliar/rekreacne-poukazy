import { describe, expect, test } from 'vitest'
import {
  getSportEligibilityWarnings,
  validateSportStructure,
  validateSportStructureWithField
} from '../src/utils/sportValidation'

describe('sportValidation', () => {
  test('validateSportStructure and validateSportStructureWithField report field and message', () => {
    expect(validateSportStructureWithField({ suma: 0, rok: 2025 })).toEqual({
      field: 'suma',
      message: 'Zadajte platnú sumu'
    })
    expect(validateSportStructureWithField({ suma: 100, rok: 1800 })).toEqual({
      field: 'rok',
      message: 'Zadajte platný rok (1900 – 2100)'
    })
    expect(
      validateSportStructureWithField({
        suma: 100,
        rok: 2025,
        datum: 'invalid-date'
      })
    ).toEqual({
      field: 'datum',
      message: 'Zadajte platný dátum'
    })
    expect(
      validateSportStructureWithField({
        suma: 100,
        rok: 2025,
        obdobieOd: new Date(2025, 6, 1),
        obdobieDo: new Date(2025, 0, 1)
      })
    ).toEqual({
      field: 'obdobieDo',
      message: 'Obdobie od nesmie byť neskôr ako obdobie do'
    })

    // Whitespace-only date strings are treated as empty (not invalid dates)
    expect(
      validateSportStructure({
        suma: 100,
        rok: 2025,
        datum: '   ',
        obdobieOd: new Date(2025, 0, 1),
        obdobieDo: new Date(2025, 6, 1)
      })
    ).toBe(null)
  })

  test('getSportEligibilityWarnings reports unmet age (with computed age), future DOB, membership, and residence criteria', () => {
    const warnings = getSportEligibilityWarnings({
      rok: 2025,
      dietaDatumNarodenia: new Date(2005, 0, 1),
      clenstvo6m: false,
      trvalyPobytSR: false
    })
    expect(warnings).toHaveLength(3)
    expect(warnings[0]).toContain('20 rokov')

    const futureDobWarnings = getSportEligibilityWarnings({
      rok: 2025,
      dietaDatumNarodenia: new Date(2030, 0, 1),
      clenstvo6m: true,
      trvalyPobytSR: true
    })
    expect(futureDobWarnings).toHaveLength(1)
    expect(futureDobWarnings[0]).toContain('budúcnosti')

    const ok = getSportEligibilityWarnings({
      rok: 2025,
      dietaDatumNarodenia: new Date(2015, 0, 1),
      clenstvo6m: true,
      trvalyPobytSR: true
    })
    expect(ok).toHaveLength(0)
  })
})
