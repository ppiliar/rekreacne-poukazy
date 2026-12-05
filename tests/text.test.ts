import { describe, expect, test } from 'vitest'
import { normalizeForSearch, pluralizeSk } from '../src/utils/text'

describe('text utilities', () => {
  test('normalizeForSearch strips diacritics, normalizes whitespace, and handles nullish values', () => {
    expect(normalizeForSearch(null)).toBe('')
    expect(normalizeForSearch(undefined)).toBe('')
    expect(normalizeForSearch('')).toBe('')
    expect(normalizeForSearch('  Ján   Novák  ')).toBe('jan novak')
    expect(normalizeForSearch('Ľubomír Žáčik')).toBe('lubomir zacik')
    expect(normalizeForSearch('Ďumbier Červený')).toBe('dumbier cerveny')
  })

  test('pluralizeSk returns proper Slovak grammatical form', () => {
    expect(pluralizeSk(0, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnancov')
    expect(pluralizeSk(1, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnanec')
    expect(pluralizeSk(2, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnanci')
    expect(pluralizeSk(3, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnanci')
    expect(pluralizeSk(4, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnanci')
    expect(pluralizeSk(5, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnancov')
    expect(pluralizeSk(11, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnancov')
    expect(pluralizeSk(21, 'zamestnanec', 'zamestnanci', 'zamestnancov')).toBe('zamestnancov')
  })
})
