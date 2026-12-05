import { describe, expect, test, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
  save: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import Zamestnanci from '../src/components/Zamestnanci.vue'

const mockedInvoke = vi.mocked(invoke)
const mockedOpen = vi.mocked(open)
const mockedSave = vi.mocked(save)

const defaultStubs = {
  ThemeToggle: true,
  Button: true,
  DataTable: true,
  Column: true,
  InputText: true,
  Menu: true
}

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

describe('Zamestnanci.vue', () => {
  const toast = { add: vi.fn() }
  const confirm = { require: vi.fn() }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('loads employees on mount and filters safely even with nullish fields', async () => {
    mockedInvoke.mockResolvedValueOnce([
      { ID: 1, Meno: 'Ján', Priezvisko: 'Novák' },
      { ID: 2, Meno: 'Peter', Priezvisko: 'Hronec' },
      { ID: 3, Meno: null, Priezvisko: null }
    ])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    expect(mockedInvoke).toHaveBeenCalledWith('get_zamestnanci')
    expect(wrapper.vm.zamestnanci).toHaveLength(3)

    wrapper.vm.search = 'nov'
    expect(wrapper.vm.filteredZamestnanci).toHaveLength(1)
    expect(wrapper.vm.filteredZamestnanci[0].ID).toBe(1)

    wrapper.vm.search = 'jan novak'
    expect(wrapper.vm.filteredZamestnanci).toHaveLength(1)
    expect(wrapper.vm.filteredZamestnanci[0].ID).toBe(1)

    wrapper.vm.search = 'novak jan'
    expect(wrapper.vm.filteredZamestnanci).toHaveLength(1)
    expect(wrapper.vm.filteredZamestnanci[0].ID).toBe(1)
  })

  test('navigation emits correct switch events', async () => {
    mockedInvoke.mockResolvedValueOnce([])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.add()
    wrapper.vm.reports()
    wrapper.vm.edit(5)
    wrapper.vm.doklady(10)
    wrapper.vm.sportDoklady(11)

    const events = wrapper.emitted('switch')!
    expect(events[0]).toEqual(['ZamestnanciAdd'])
    expect(events[1]).toEqual(['Reports'])
    expect(events[2]).toEqual(['ZamestnanciEdit', 5])
    expect(events[3]).toEqual(['Doklady', 10])
    expect(events[4]).toEqual(['SportDoklady', 11])
  })

  test('remove rejects invalid ID without opening confirm', async () => {
    mockedInvoke.mockResolvedValueOnce([])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    wrapper.vm.remove('bad-id')
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))
    expect(confirm.require).not.toHaveBeenCalled()
  })

  test('remove uses confirm and invokes backend on accept', async () => {
    mockedInvoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák' }])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: { ThemeToggle: true, Button: true, DataTable: true, Column: true, InputText: true },
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    const reloadSpy = vi.spyOn(wrapper.vm, 'loadZamestnanci').mockResolvedValue()
    mockedInvoke.mockResolvedValueOnce(null)

    wrapper.vm.remove(1)
    expect(confirm.require).toHaveBeenCalled()

    const opts = confirm.require.mock.calls[0][0] as {
      message: string
      acceptClass?: string
      accept: () => Promise<void>
    }
    expect(opts.acceptClass).toBe('p-button-danger')
    expect(opts.message).toContain('rekreačné a športové doklady')
    await opts.accept()

    expect(mockedInvoke).toHaveBeenCalledWith('remove_zamestnanec', { id: 1 })
    expect(reloadSpy).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('exportBackup saves via dialog and handles cancellation', async () => {
    mockedInvoke.mockResolvedValueOnce([])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    mockedSave.mockResolvedValueOnce(null)
    await wrapper.vm.exportBackup()
    expect(mockedInvoke).not.toHaveBeenCalledWith('export_backup', expect.anything())

    mockedSave.mockResolvedValueOnce('C:\\backups\\rekredb-zaloha.db')
    mockedInvoke.mockResolvedValueOnce(null)
    await wrapper.vm.exportBackup()

    expect(mockedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
      })
    )
    expect(mockedInvoke).toHaveBeenCalledWith('export_backup', {
      destPath: 'C:\\backups\\rekredb-zaloha.db'
    })
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })

  test('restoreBackup opens file, confirms, restores, and reloads employees', async () => {
    mockedInvoke.mockResolvedValueOnce([{ ID: 1, Meno: 'Ján', Priezvisko: 'Novák' }])

    const wrapper = shallowMount(Zamestnanci, {
      global: {
        stubs: defaultStubs,
        mocks: { $toast: toast, $confirm: confirm }
      }
    })

    await flushPromises()

    mockedOpen.mockResolvedValueOnce(null)
    await wrapper.vm.restoreBackup()
    expect(confirm.require).not.toHaveBeenCalled()

    const reloadSpy = vi.spyOn(wrapper.vm, 'loadZamestnanci').mockResolvedValue()
    mockedOpen.mockResolvedValueOnce('C:\\backups\\rekredb-auto.db')
    mockedInvoke.mockResolvedValueOnce(null)

    await wrapper.vm.restoreBackup()
    expect(confirm.require).toHaveBeenCalled()

    const opts = confirm.require.mock.calls[0][0] as { accept: () => Promise<void> }
    await opts.accept()

    expect(mockedInvoke).toHaveBeenCalledWith('restore_backup', {
      sourcePath: 'C:\\backups\\rekredb-auto.db'
    })
    expect(reloadSpy).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }))
  })
})
