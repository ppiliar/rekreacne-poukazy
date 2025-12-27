import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import SportDokladyEdit from '../src/components/SportDokladyEdit.vue'

async function flushPromises() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('SportDokladyEdit.vue', () => {
  const toast = { add: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads sport doklad and computes preplatene excluding current doc from used sum', async () => {
    invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_sport_doklad') {
        expect(args).toEqual({ id: 7 })
        return {
          ID: 7,
          ZAM_ID: 10,
          DietaMeno: 'A',
          DietaPriezvisko: 'B',
          DietaDatumNarodenia: '2010-01-01',
          OrganizaciaNazov: 'Org',
          ObdobieOd: '2025-01-01',
          ObdobieDo: '2025-06-01',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 1000,
          Datum: '2025-02-03',
          Schvalene: 'Schválené',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_sport_doklady') {
        // include current doc + another approved doc
        return [
          { ID: 7, Preplatene: '100', Schvalene: 'Schválené' },
          { ID: 8, Preplatene: '200', Schvalene: 'Schválené' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()
    await wrapper.vm.$nextTick()

    // used sum should exclude ID 7 => only 200 used, remaining 75
    // requested = 1000*0.55 = 550 -> min(550,75)=75
    expect(wrapper.vm.form.preplatene).toBe(75)
  })

  test('parses multiple date fields from database', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 8,
          ZAM_ID: 11,
          DietaMeno: 'Jana',
          DietaPriezvisko: 'Test',
          DietaDatumNarodenia: '15.06.2012',
          OrganizaciaNazov: 'Club',
          ObdobieOd: '01.01.2025',
          ObdobieDo: '30.06.2025',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 500,
          Datum: '25.02.2025',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_sport_doklady') return []
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyEdit, {
      props: { compData: { zamId: 11, dokladId: 8 } },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    expect(wrapper.vm.form.dietaDatumNarodenia).toBeInstanceOf(Date)
    expect(wrapper.vm.form.dietaDatumNarodenia.getFullYear()).toBe(2012)
    expect(wrapper.vm.form.dietaDatumNarodenia.getMonth()).toBe(5) // June
    expect(wrapper.vm.form.dietaDatumNarodenia.getDate()).toBe(15)

    expect(wrapper.vm.form.obdobieOd).toBeInstanceOf(Date)
    expect(wrapper.vm.form.obdobieOd.getFullYear()).toBe(2025)
    expect(wrapper.vm.form.obdobieOd.getMonth()).toBe(0) // January

    expect(wrapper.vm.form.obdobieDo).toBeInstanceOf(Date)
    expect(wrapper.vm.form.obdobieDo.getMonth()).toBe(5) // June

    expect(wrapper.vm.form.datum).toBeInstanceOf(Date)
    expect(wrapper.vm.form.datum.getDate()).toBe(25)
  })

  test('submit calls update_sport_doklad and navigates back', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 7,
          ZAM_ID: 10,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '-',
          OrganizaciaNazov: '',
          ObdobieOd: '-',
          ObdobieDo: '-',
          Clenstvo6M: 0,
          TrvalyPobytSR: 1,
          Suma: 100,
          Datum: '2025-02-03',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'update_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyEdit, {
      props: { compData: { zamId: 10, dokladId: 7 } },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.suma = 0
    await wrapper.vm.submit()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))

    vi.clearAllMocks()

    wrapper.vm.form.suma = 100
    wrapper.vm.form.rok = 2025
    wrapper.vm.form.schvalene = 'Schválené'
    wrapper.vm.form.datum = new Date('2025-02-03T00:00:00Z')

    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith(
      'update_sport_doklad',
      expect.objectContaining({
        id: 7,
        zamId: 10,
        suma: 100,
        rok: 2025,
        datum: '2025-02-03'
      })
    )

    expect(wrapper.emitted('switch')?.[0]).toEqual(['SportDoklady', 10])
  })

  test('submit formats multiple Date objects to ISO strings', async () => {
    invoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklad') {
        return {
          ID: 9,
          ZAM_ID: 12,
          DietaMeno: '',
          DietaPriezvisko: '',
          DietaDatumNarodenia: '-',
          OrganizaciaNazov: '',
          ObdobieOd: '-',
          ObdobieDo: '-',
          Clenstvo6M: 1,
          TrvalyPobytSR: 1,
          Suma: 200,
          Datum: '-',
          Schvalene: 'Čakajúce',
          Poznamka: '',
          Rok: 2025,
          Preplatene: 0
        }
      }
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'update_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    const wrapper = shallowMount(SportDokladyEdit, {
      props: { compData: { zamId: 12, dokladId: 9 } },
      global: {
        stubs: {
          ThemeToggle: true,
          Button: true,
          Checkbox: true,
          DatePicker: true,
          Dropdown: true,
          InputNumber: true,
          InputText: true,
          Textarea: true
        },
        mocks: { $toast: toast }
      }
    })

    await flushPromises()

    wrapper.vm.form.dietaDatumNarodenia = new Date(2010, 5, 15) // June 15, 2010
    wrapper.vm.form.obdobieOd = new Date(2025, 0, 1) // Jan 1, 2025
    wrapper.vm.form.obdobieDo = new Date(2025, 5, 30) // June 30, 2025
    wrapper.vm.form.datum = new Date(2025, 1, 20) // Feb 20, 2025

    await wrapper.vm.submit()

    expect(invoke).toHaveBeenCalledWith(
      'update_sport_doklad',
      expect.objectContaining({
        dietaDatumNarodenia: '2010-06-15',
        obdobieOd: '2025-01-01',
        obdobieDo: '2025-06-30',
        datum: '2025-02-20'
      })
    )
  })
})
