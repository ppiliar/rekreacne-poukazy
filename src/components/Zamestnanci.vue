<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button class="control-button" :label="'Pridať zamestnanca'" @click="add">
          <template #icon>
            <PlusIcon class="icon" />
          </template>
        </Button>
      </div>
      <div class="controls-right">
        <Button
          class="control-button"
          severity="secondary"
          outlined
          :label="'Záloha'"
          aria-haspopup="true"
          aria-controls="backup-menu"
          :aria-expanded="backupMenuOpen"
          @click="toggleBackupMenu"
        >
          <template #icon>
            <DatabaseBackupIcon class="icon" />
          </template>
        </Button>
        <Menu
          id="backup-menu"
          ref="backupMenu"
          :model="backupMenuItems"
          :popup="true"
          @show="backupMenuOpen = true"
          @hide="backupMenuOpen = false"
        />
        <Button class="control-button" severity="secondary" outlined :label="'Reporty'" @click="reports">
          <template #icon>
            <ChartBarIcon class="icon" />
          </template>
        </Button>
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="list-toolbar">
        <div class="title-group">
          <h1 class="page-title">Zamestnanci</h1>
          <span class="count-badge">{{ countLabel }}</span>
        </div>
        <div class="search-wrap">
          <IconField class="search-field">
            <InputIcon>
              <SearchIcon class="search-icon" />
            </InputIcon>
            <InputText
              v-model="search"
              placeholder="Vyhľadať podľa mena alebo priezviska"
              aria-label="Vyhľadať zamestnanca"
              class="search-input"
            />
          </IconField>
          <Button
            v-if="search"
            text
            rounded
            severity="secondary"
            class="search-clear-btn"
            aria-label="Vymazať vyhľadávanie"
            v-tooltip.top="'Vymazať vyhľadávanie'"
            @click="search = ''"
          >
            <template #icon><XIcon class="icon" /></template>
          </Button>
        </div>
      </div>

      <div class="table">
        <DataTable
          :value="filteredZamestnanci"
          dataKey="ID"
          :loading="loading"
          :sortField="sortField"
          :sortOrder="sortOrder"
          stripedRows
          showGridlines
          @sort="onSort"
        >
          <Column field="Meno" header="Meno" sortable style="width: 220px" />
          <Column field="Priezvisko" header="Priezvisko" sortable style="width: 220px" />
          <Column header="Akcie" headerStyle="text-align:right" bodyStyle="text-align:right" style="width: 220px">
            <template #body="{ data }">
              <div class="row-actions">
                <Button
                  severity="primary"
                  rounded
                  text
                  aria-label="Rekreačné doklady"
                  v-tooltip.top="'Rekreačné doklady'"
                  @click="doklady(data.ID)"
                >
                  <template #icon><UmbrellaIcon class="icon" /></template>
                </Button>
                <Button
                  severity="info"
                  rounded
                  text
                  aria-label="Športové doklady"
                  v-tooltip.top="'Športové doklady'"
                  @click="sportDoklady(data.ID)"
                >
                  <template #icon><DumbbellIcon class="icon" /></template>
                </Button>
                <Button
                  severity="warn"
                  rounded
                  text
                  aria-label="Upraviť zamestnanca"
                  v-tooltip.top="'Upraviť zamestnanca'"
                  @click="edit(data.ID)"
                >
                  <template #icon><PencilIcon class="icon" /></template>
                </Button>
                <Button
                  severity="danger"
                  rounded
                  text
                  aria-label="Odstrániť zamestnanca"
                  v-tooltip.top="'Odstrániť zamestnanca'"
                  @click="remove(data.ID)"
                >
                  <template #icon><Trash2Icon class="icon" /></template>
                </Button>
              </div>
            </template>
          </Column>

          <template #empty>
            <div class="empty-state">
              <template v-if="search.trim()">
                Pre výraz „{{ search.trim() }}“ sa nenašli žiadni zamestnanci.
              </template>
              <template v-else>
                Zatiaľ nie sú evidovaní žiadni zamestnanci. Kliknite na „Pridať zamestnanca“.
              </template>
            </div>
          </template>
        </DataTable>
      </div>
    </main>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import {
  DatabaseBackup as DatabaseBackupIcon,
  Dumbbell as DumbbellIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Search as SearchIcon,
  Trash2 as Trash2Icon,
  Umbrella as UmbrellaIcon,
  X as XIcon,
  ChartBar as ChartBarIcon
} from 'lucide-vue-next'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DataTable, { type DataTableSortEvent } from 'primevue/datatable'
import Column from 'primevue/column'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import Menu from 'primevue/menu'
import Tooltip from 'primevue/tooltip'
import type { MenuItem } from 'primevue/menuitem'
import type { UiState, Zamestnanec } from '../types/models'
import { formatDate } from '../utils/dateFormat'
import { normalizeForSearch, pluralizeSk } from '../utils/text'

export default defineComponent({
  name: 'Zamestnanci',
  inject: {
    uiState: { default: null }
  },
  components: {
    DatabaseBackupIcon,
    PlusIcon,
    SearchIcon,
    UmbrellaIcon,
    DumbbellIcon,
    PencilIcon,
    Trash2Icon,
    XIcon,
    ChartBarIcon,
    ThemeToggle,
    Button,
    DataTable,
    Column,
    IconField,
    InputIcon,
    InputText,
    Menu
  },
  directives: {
    tooltip: Tooltip
  },
  data(): {
    zamestnanci: Zamestnanec[]
    search: string
    sortField: string
    sortOrder: number
    loading: boolean
    backupMenuOpen: boolean
    backupMenuItems: MenuItem[]
  } {
    const state = (this as unknown as { uiState?: UiState | null }).uiState
    return {
      zamestnanci: [],
      search: state?.zamestnanciSearch ?? '',
      sortField: state?.zamestnanciSortField ?? 'Priezvisko',
      sortOrder: state?.zamestnanciSortOrder ?? 1,
      loading: false,
      backupMenuOpen: false,
      backupMenuItems: [
        {
          label: 'Exportovať zálohu',
          command: () => {
            void this.exportBackup()
          }
        },
        {
          label: 'Obnoviť zo zálohy',
          command: () => {
            void this.restoreBackup()
          }
        }
      ]
    }
  },
  computed: {
    filteredZamestnanci(): Zamestnanec[] {
      const normalizedQuery = normalizeForSearch(this.search)
      if (!normalizedQuery) return this.zamestnanci

      const tokens = normalizedQuery.split(' ').filter(Boolean)
      return this.zamestnanci.filter(data => {
        const fullName = normalizeForSearch(`${data.Meno ?? ''} ${data.Priezvisko ?? ''}`)
        return tokens.every(token => fullName.includes(token))
      })
    },
    countLabel(): string {
      const total = this.zamestnanci.length
      const filtered = this.filteredZamestnanci.length
      if (this.search.trim()) {
        return `${filtered} z ${total}`
      }
      return `${total} ${pluralizeSk(total, 'zamestnanec', 'zamestnanci', 'zamestnancov')}`
    }
  },
  watch: {
    search(val: string) {
      const state = (this as unknown as { uiState?: UiState | null }).uiState
      if (state) {
        state.zamestnanciSearch = val
      }
    }
  },
  async mounted() {
    await this.loadZamestnanci()
  },
  methods: {
    async loadZamestnanci() {
      this.loading = true
      try {
        this.zamestnanci = await invoke<Zamestnanec[]>('get_zamestnanci')
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní zamestnancov: ' + error, life: 4000 })
      } finally {
        this.loading = false
      }
    },
    onSort(event: DataTableSortEvent) {
      const field = typeof event.sortField === 'string' ? event.sortField : 'Priezvisko'
      const order = typeof event.sortOrder === 'number' ? event.sortOrder : 1
      this.sortField = field
      this.sortOrder = order
      const state = (this as unknown as { uiState?: UiState | null }).uiState
      if (state) {
        state.zamestnanciSortField = field
        state.zamestnanciSortOrder = order
      }
    },
    setCurrentEmployee(id: number | string) {
      const state = (this as unknown as { uiState?: UiState | null }).uiState
      if (!state) return
      const zamId = Number(id)
      const found = this.zamestnanci.find(z => z.ID === zamId)
      state.currentEmployee = found ? { ...found } : null
    },
    add() {
      this.$emit('switch', 'ZamestnanciAdd')
    },
    reports() {
      this.$emit('switch', 'Reports')
    },
    edit(id: number | string) {
      this.setCurrentEmployee(id)
      this.$emit('switch', 'ZamestnanciEdit', id)
    },
    remove(id: number | string) {
      const zamId = Number(id)
      if (!Number.isInteger(zamId)) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      const zam = this.zamestnanci.find(z => z.ID === zamId)
      const name = zam ? `${zam.Meno} ${zam.Priezvisko}` : 'zamestnanca'

      this.$confirm.require({
        header: 'Potvrdenie',
        message: `Naozaj odstrániť ${name}? Odstránia sa aj všetky rekreačné a športové doklady tohto zamestnanca.`,
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: async () => {
          try {
            await invoke('remove_zamestnanec', { id: zamId })
            await this.loadZamestnanci()
            this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol odstránený', life: 2500 })
          } catch (error) {
            this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    doklady(id: number | string) {
      this.setCurrentEmployee(id)
      this.$emit('switch', 'Doklady', id)
    },
    sportDoklady(id: number | string) {
      this.setCurrentEmployee(id)
      this.$emit('switch', 'SportDoklady', id)
    },
    toggleBackupMenu(event: Event) {
      ;(this.$refs.backupMenu as { toggle: (event: Event) => void } | undefined)?.toggle(event)
    },
    async exportBackup() {
      try {
        const today = formatDate(new Date()) || 'zaloha'
        const destPath = await save({
          title: 'Exportovať zálohu databázy',
          defaultPath: `rekredb-zaloha-${today}.db`,
          filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
        })
        if (!destPath) return

        await invoke('export_backup', { destPath })
        this.$toast.add({
          severity: 'success',
          summary: 'OK',
          detail: 'Záloha databázy bola exportovaná',
          life: 3000
        })
      } catch (error) {
        this.$toast.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri exporte zálohy: ' + error,
          life: 4000
        })
      }
    },
    async restoreBackup() {
      try {
        const selected = await open({
          title: 'Vybrať zálohu databázy na obnovu',
          multiple: false,
          directory: false,
          filters: [{ name: 'SQLite databáza', extensions: ['db'] }]
        })
        if (!selected || Array.isArray(selected)) return

        const sourcePath = selected
        this.$confirm.require({
          header: 'Potvrdenie obnovy databázy',
          message:
            'Obnovením zálohy sa prepíšu aktuálne dáta (pred obnovou sa vytvorí bezpečnostná záloha). Naozaj pokračovať?',
          acceptLabel: 'Obnoviť',
          rejectLabel: 'Zrušiť',
          acceptClass: 'p-button-danger',
          rejectClass: 'p-button-secondary',
          accept: async () => {
            try {
              await invoke('restore_backup', { sourcePath })
              await this.loadZamestnanci()
              this.$toast.add({
                severity: 'success',
                summary: 'OK',
                detail: 'Databáza bola obnovená zo zálohy',
                life: 3500
              })
            } catch (error) {
              this.$toast.add({
                severity: 'error',
                summary: 'Chyba',
                detail: 'Chyba pri obnove databázy: ' + error,
                life: 4000
              })
            }
          }
        })
      } catch (error) {
        this.$toast.add({
          severity: 'error',
          summary: 'Chyba',
          detail: 'Chyba pri výbere zálohy: ' + error,
          life: 4000
        })
      }
    }
  }
})
</script>

<style scoped>
.list-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.count-badge {
  font-size: 13px;
  font-weight: 500;
  color: var(--p-text-muted-color);
  padding: 2px 10px;
  border-radius: 12px;
  border: 1px solid var(--app-border-color);
  background: var(--app-card-bg);
}

.search-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 280px;
  flex: 0 1 360px;
}

.search-field {
  flex: 1;
}

.search-icon {
  width: 15px;
  height: 15px;
}

.search-input {
  width: 100%;
}

.table {
  padding: 20px;
  background: var(--app-card-bg);
  border-radius: var(--app-radius);
  overflow-x: auto;
  border: 1px solid var(--app-border-color);
}

.control-button {
  min-height: 2.5rem;
}

@media (max-width: 640px) {
  .search-wrap {
    width: 100%;
    flex: 1 1 100%;
  }
}
</style>
