import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Tooltip } from 'radix-ui'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { AppProvider } from '../src/context/AppContext'
import { SportDokladyAdd } from '../src/components/SportDokladyAdd'
import { resetToasts, toastService } from '../src/utils/toast'
import type { ViewName } from '../src/types/models'

const mockedInvoke = vi.mocked(invoke)

function renderSportAdd(compData: number | string = 10, onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()) {
  return render(
    <AppProvider>
      <Tooltip.Provider>
        <SportDokladyAdd compData={compData} onSwitch={onSwitch} />
      </Tooltip.Provider>
    </AppProvider>
  )
}

async function selectOption(triggerId: string, optionText: string) {
  const trigger = document.getElementById(triggerId)!
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const option = await screen.findByRole('option', { name: optionText })
  fireEvent.click(option)
}

describe('SportDokladyAdd', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetToasts()
  })

  test('auto-calculates preplatene using only approved existing sums and loads once on mount', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') {
        return [
          { ID: 1, Preplatene: 200, Schvalene: 'Schválené' },
          { ID: 2, Preplatene: 50, Schvalene: 'Čakajúce' }
        ]
      }
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10)

    await waitFor(() => expect(mockedInvoke.mock.calls.filter(c => c[0] === 'get_sport_doklady')).toHaveLength(1))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const preplateneInput = document.getElementById('preplatene-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '1000' } })
    await waitFor(() => expect(preplateneInput.value).toBe('75,00'))

    await selectOption('schvalene', 'Zamietnuté')
    await waitFor(() => expect(preplateneInput.value).toBe('0,00'))
  })

  test('blocks invalid period range and still allows saving with non-blocking eligibility warning', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10, onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 10, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    const rokInput = document.getElementById('rok-input') as HTMLInputElement
    const obdobieOdInput = document.getElementById('obdobie_od-input') as HTMLInputElement
    const obdobieDoInput = document.getElementById('obdobie_do-input') as HTMLInputElement
    const datumInput = document.getElementById('datum-input') as HTMLInputElement

    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    fireEvent.focus(rokInput)
    fireEvent.change(rokInput, { target: { value: '2025' } })
    fireEvent.change(obdobieOdInput, { target: { value: '01.06.2025' } })
    fireEvent.change(obdobieDoInput, { target: { value: '01.01.2025' } })

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(mockedInvoke).not.toHaveBeenCalledWith('add_sport_doklad', expect.anything())

    vi.clearAllMocks()
    fireEvent.change(document.getElementById('dieta_meno')!, { target: { value: 'A' } })
    fireEvent.change(document.getElementById('dieta_priezvisko')!, { target: { value: 'B' } })
    fireEvent.change(datumInput, { target: { value: '03.02.2025' } })
    fireEvent.change(obdobieOdInput, { target: { value: '01.01.2025' } })
    fireEvent.change(obdobieDoInput, { target: { value: '01.06.2025' } })
    await selectOption('schvalene', 'Schválené')
    fireEvent.click(document.getElementById('pobyt')!) // uncheck default true

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'add_sport_doklad',
        expect.objectContaining({
          zamId: 10,
          suma: 100,
          rok: 2025,
          datum: '2025-02-03',
          clenstvo6m: 0,
          trvalyPobytSr: 0
        })
      )
    )
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }))
    expect(onSwitch).toHaveBeenCalledWith('SportDoklady', 10)
  })

  test('submit formats null dates properly', async () => {
    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') return null
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(11)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 11, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '150' } })

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith(
        'add_sport_doklad',
        expect.objectContaining({
          datum: '-',
          dietaDatumNarodenia: '',
          obdobieOd: '',
          obdobieDo: ''
        })
      )
    )
  })

  test('does not emit saved eligibility warning toast when add_sport_doklad fails', async () => {
    const toastSpy = vi.spyOn(toastService, 'add')
    const onSwitch = vi.fn<(view: ViewName, data?: unknown) => void>()

    mockedInvoke.mockImplementation(async cmd => {
      if (cmd === 'get_sport_doklady') return []
      if (cmd === 'add_sport_doklad') throw new Error('db fail')
      throw new Error(`unexpected invoke ${cmd}`)
    })

    renderSportAdd(10, onSwitch)
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('get_sport_doklady', { zamId: 10, rok: expect.any(Number) }))

    const sumaInput = document.getElementById('suma-input') as HTMLInputElement
    fireEvent.focus(sumaInput)
    fireEvent.change(sumaInput, { target: { value: '100' } })
    await selectOption('schvalene', 'Schválené')

    fireEvent.click(screen.getByRole('button', { name: 'Pridať' }))

    await waitFor(() => expect(toastSpy).toHaveBeenCalledTimes(1))
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
    expect(onSwitch).not.toHaveBeenCalled()
  })
})
