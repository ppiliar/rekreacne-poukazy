<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="secondary" outlined :label="'Späť'" @click="back">
          <template #icon><ArrowLeftIcon class="icon" /></template>
        </Button>
        <Button :label="'Pridať doklad'" @click="add">
          <template #icon><PlusIcon class="icon" /></template>
        </Button>
      </div>
      <div class="controls-right">
        <Button severity="secondary" outlined :label="'Tlačiť'" @click="printPdf">
          <template #icon><PrinterIcon class="icon" /></template>
        </Button>
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="summary-grid">
        <div class="dashboard">
          <div class="employee-header">
            <h1 class="employee-name">{{ zamestnanec.Meno }} {{ zamestnanec.Priezvisko }}</h1>
            <span class="page-badge badge-rekreacia">
              <UmbrellaIcon class="badge-icon" /> Rekreačné
            </span>
          </div>
          <div class="stat-row">
            <div class="label">Cena zájazdov celkom:</div>
            <div class="value">{{ celkSuma }} €</div>
          </div>
          <div class="stat-row">
            <div class="label">Celkovo preplatené (schválené):</div>
            <div class="value">{{ celkPrep }} €</div>
          </div>
          <div class="stat-row">
            <div class="label">Možné preplatiť:</div>
            <div class="value">{{ moznePrep }} €</div>
          </div>
        </div>

        <div class="dashboard dashboard-right">
          <div class="progress-wrap">
            <Knob :modelValue="percent" readonly :size="110" valueTemplate="{value}%" />
            <div class="progress">{{ celkPrep }} / {{ maxPreplatenieFormatted }} €</div>
          </div>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-bar-left">
          <label class="filter-label" for="rok-filter">Rok:</label>
          <Select
            inputId="rok-filter"
            v-model="rok"
            :options="roky"
            optionLabel="Rok"
            optionValue="Rok"
            class="year-select"
          />
        </div>
        <div class="filter-bar-right" role="group" aria-label="Typ dokladov">
          <Button size="small" label="Rekreačné" aria-current="page">
            <template #icon><UmbrellaIcon class="icon" /></template>
          </Button>
          <Button size="small" severity="secondary" outlined label="Športové" @click="switchToSport">
            <template #icon><DumbbellIcon class="icon" /></template>
          </Button>
        </div>
      </div>

      <div class="table">
        <DataTable :value="tableData" dataKey="ID" :loading="loading" scrollable stripedRows showGridlines>
          <Column
            field="Suma"
            header="Cena zájazdu"
            sortable
            style="min-width: 130px"
            headerStyle="text-align: right"
            bodyStyle="text-align: right"
          >
            <template #body="{ data }">
              <span class="table-num">{{ sumaFormatter(data) }} €</span>
            </template>
          </Column>
          <Column field="Datum" header="Dátum" sortable style="min-width: 120px">
            <template #body="{ data }">
              <span class="table-num">{{ datumFormatter(data.Datum) }}</span>
            </template>
          </Column>
          <Column
            field="Preplatene"
            header="Preplatené"
            sortable
            style="min-width: 120px"
            headerStyle="text-align: right"
            bodyStyle="text-align: right"
          >
            <template #body="{ data }">
              <span class="table-num">{{ prepFormatter(data) }} €</span>
            </template>
          </Column>
          <Column field="Schvalene" header="Stav" sortable style="min-width: 120px">
            <template #body="{ data }">
              <Tag :value="data.Schvalene" :severity="statusSeverity(data.Schvalene)" />
            </template>
          </Column>
          <Column field="Poznamka" header="Poznámka" style="min-width: 180px" />
          <Column
            header="Akcie"
            style="min-width: 110px"
            headerStyle="text-align: right"
            bodyStyle="text-align: right"
          >
            <template #body="{ data }">
              <div class="row-actions">
                <Button
                  severity="warn"
                  rounded
                  text
                  aria-label="Upraviť doklad"
                  v-tooltip.top="'Upraviť doklad'"
                  @click.stop="edit(data.ID)"
                >
                  <template #icon><PencilIcon class="icon" /></template>
                </Button>
                <Button
                  severity="danger"
                  rounded
                  text
                  aria-label="Odstrániť doklad"
                  v-tooltip.top="'Odstrániť doklad'"
                  @click.stop="remove(data.ID)"
                >
                  <template #icon><Trash2Icon class="icon" /></template>
                </Button>
              </div>
            </template>
          </Column>

          <template #empty>
            <div class="empty-state">Žiadne doklady za rok {{ rok }}.</div>
          </template>
        </DataTable>
      </div>
    </main>

    <!-- Print / PDF layout (hidden on screen; visible only in print) -->
    <section class="print-only" aria-hidden="true">
      <div class="print-header">
        <div class="print-title">Rekreačné poukazy – doklady</div>
        <div class="print-meta">
          <div><strong>Zamestnanec:</strong> {{ zamestnanec.Meno }} {{ zamestnanec.Priezvisko }}</div>
          <div><strong>Rok:</strong> {{ rok }}</div>
          <div><strong>Vytvorené:</strong> {{ printCreatedAt }}</div>
        </div>
      </div>

      <div class="print-summary">
        <div><strong>Cena zájazdov celkom:</strong> {{ celkSuma }} €</div>
        <div><strong>Celkovo preplatené (schválené):</strong> {{ celkPrep }} €</div>
        <div><strong>Možné preplatiť:</strong> {{ moznePrep }} €</div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th style="width: 16%">Cena zájazdu</th>
            <th style="width: 16%">Dátum</th>
            <th style="width: 16%">Preplatené</th>
            <th style="width: 16%">Stav</th>
            <th>Poznámka</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="doc in tableData" :key="doc.ID">
            <td class="num">{{ sumaFormatter(doc) }} €</td>
            <td>{{ datumFormatter(doc.Datum) }}</td>
            <td class="num">{{ prepFormatter(doc) }} €</td>
            <td>{{ doc.Schvalene }}</td>
            <td class="note">{{ doc.Poznamka }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import {
  ArrowLeft as ArrowLeftIcon,
  Dumbbell as DumbbellIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Printer as PrinterIcon,
  Trash2 as Trash2Icon,
  Umbrella as UmbrellaIcon
} from 'lucide-vue-next'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Select from 'primevue/select'
import Knob from 'primevue/knob'
import Tag from 'primevue/tag'
import Tooltip from 'primevue/tooltip'
import { formatDecimal } from '../utils/numberFormat'
import { formatDateDisplay } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, fromCents, toCents } from '../utils/money'
import type { ApprovalStatus, DateInput, Doklad, Rok, UiState, Zamestnanec } from '../types/models'

export default defineComponent({
  name: 'Doklady',
  inject: {
    uiState: { default: null }
  },
  props: {
    compData: {
      type: [Number, String] as PropType<number | string>,
      required: false
    }
  },
  components: {
    ArrowLeftIcon,
    DumbbellIcon,
    PlusIcon,
    PrinterIcon,
    PencilIcon,
    Trash2Icon,
    UmbrellaIcon,
    ThemeToggle,
    Button,
    DataTable,
    Column,
    Select,
    Knob,
    Tag
  },
  directives: {
    tooltip: Tooltip
  },
  data(): {
    zamestnanec: Partial<Zamestnanec>
    tableData: Doklad[]
    rok: number
    roky: Rok[]
    celkSuma: string
    celkPrep: string
    maxPreplatenie: number
    loading: boolean
    printCreatedAt: string
  } {
    const state = (this as unknown as { uiState?: UiState | null }).uiState
    const savedRok = state?.selectedRokByScope?.[`doklady:${this.compData}`]
    return {
      zamestnanec: {},
      tableData: [],
      rok: savedRok ?? this.getCurrentYear(),
      roky: [],
      celkSuma: formatDecimal(0),
      celkPrep: formatDecimal(0),
      maxPreplatenie: MAX_PREPLATENIE,
      loading: false,
      printCreatedAt: ''
    }
  },
  computed: {
    moznePrep(): string {
      const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(this.celkPrep))
      return formatDecimal(fromCents(remainingCents))
    },
    percent(): number {
      const prepCents = toCents(this.celkPrep)
      const pct = Math.floor((prepCents / MAX_PREPLATENIE_CENTS) * 100)
      return Math.min(100, Math.max(0, pct))
    },
    maxPreplatenieFormatted(): string {
      return formatDecimal(this.maxPreplatenie)
    }
  },
  watch: {
    rok(val: number) {
      const state = (this as unknown as { uiState?: UiState | null }).uiState
      if (state && this.compData !== undefined && this.compData !== null) {
        state.selectedRokByScope[`doklady:${this.compData}`] = val
      }
      this.updateTable()
    }
  },
  async mounted() {
    const state = (this as unknown as { uiState?: UiState | null }).uiState
    if (state && this.compData !== undefined && this.compData !== null) {
      state.selectedRokByScope[`doklady:${this.compData}`] = this.rok
    }
    await this.loadData()

    window.addEventListener('afterprint', this.onAfterPrint)
  },
  beforeUnmount() {
    window.removeEventListener('afterprint', this.onAfterPrint)
  },
  methods: {
    async loadData() {
      this.loading = true
      try {
        this.zamestnanec = await invoke<Zamestnanec>('get_zamestnanec', { id: this.compData })
        const state = (this as unknown as { uiState?: UiState | null }).uiState
        if (state && this.zamestnanec && typeof this.zamestnanec.ID === 'number') {
          state.currentEmployee = { ...(this.zamestnanec as Zamestnanec) }
        }
        await this.loadRoky()
        await this.updateTable()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      } finally {
        this.loading = false
      }
    },
    async loadRoky() {
      try {
        this.roky = await invoke<Rok[]>('get_roky')
        const currentYear = this.getCurrentYear()
        if (!this.roky.find(r => r.Rok === currentYear)) {
          this.roky.unshift({ Rok: currentYear })
        }
      } catch {
        this.roky = [{ Rok: this.getCurrentYear() }]
      }
    },
    async updateTable() {
      this.loading = true
      try {
        this.tableData = await invoke<Doklad[]>('get_doklady', { zamId: this.compData, rok: this.rok })
        this.calculateTotals()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní dokladov: ' + error, life: 4000 })
      } finally {
        this.loading = false
      }
    },
    calculateTotals() {
      const totalSumaCents = this.tableData.reduce((sum, doc) => sum + toCents(doc.Suma), 0)
      const totalApprovedPrepCents = this.tableData
        .filter(doc => doc.Schvalene === 'Schválené')
        .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)

      this.celkSuma = formatDecimal(fromCents(totalSumaCents))
      this.celkPrep = formatDecimal(fromCents(totalApprovedPrepCents))
    },
    statusSeverity(status: ApprovalStatus | string): 'success' | 'warn' | 'danger' | 'secondary' {
      if (status === 'Schválené') return 'success'
      if (status === 'Čakajúce') return 'warn'
      if (status === 'Zamietnuté') return 'danger'
      return 'secondary'
    },
    back() {
      this.$emit('switch', 'Zamestnanci')
    },
    switchToSport() {
      this.$emit('switch', 'SportDoklady', this.compData)
    },
    add() {
      this.$emit('switch', 'DokladyAdd', this.compData)
    },
    edit(id: number | string) {
      this.$emit('switch', 'DokladyEdit', { zamId: this.compData, dokladId: id })
    },
    remove(id: number | string) {
      const dokladId = Number(id)
      if (!Number.isInteger(dokladId)) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID dokladu', life: 4000 })
        return
      }

      this.$confirm.require({
        header: 'Potvrdenie',
        message: 'Naozaj odstrániť tento doklad?',
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        acceptClass: 'p-button-danger',
        rejectClass: 'p-button-secondary',
        accept: async () => {
          try {
            await invoke('remove_doklad', { id: dokladId })
            await this.updateTable()
            this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol odstránený', life: 2500 })
          } catch (error) {
            this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    printPdf() {
      this.printCreatedAt = new Intl.DateTimeFormat('sk-SK', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date())

      this.$nextTick(() => {
        window.print()
      })
    },
    onAfterPrint() {
      // no-op; kept for potential future cleanups
    },
    getCurrentYear(): number {
      return new Date().getFullYear()
    },
    datumFormatter(datum: DateInput): string {
      return formatDateDisplay(datum)
    },
    sumaFormatter(row: Doklad): string {
      return formatDecimal(row.Suma)
    },
    prepFormatter(row: Doklad): string {
      return formatDecimal(row.Preplatene)
    }
  }
})
</script>

<style scoped>
.dashboard {
  min-height: 140px;
  height: auto;
  padding: 14px 20px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-radius);
}

.dashboard-right {
  display: flex;
  align-items: center;
  justify-content: center;
}

.summary-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.stat-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
}

.label {
  font-weight: 600;
}

.value {
  font-variant-numeric: tabular-nums;
}

.employee-header {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.employee-name {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
  line-height: 1.2;
}

.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
  padding: 12px 16px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-radius);
}

.filter-bar-left,
.filter-bar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.filter-label {
  font-weight: 600;
  font-size: 14px;
}

.year-select {
  width: 140px;
}

.table {
  margin-top: 12px;
  padding: 20px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: var(--app-radius);
  overflow-x: auto;
}

.progress {
  padding: 20px;
  text-align: center;
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.progress-wrap {
  display: flex;
  align-items: center;
  gap: 18px;
}

.print-only {
  display: none;
}

@media print {
  .page {
    display: block !important;
    height: auto;
    min-height: 0;
    overflow: visible !important;
  }

  .page-header,
  .page-main {
    display: none !important;
  }

  .print-only {
    display: block;
    padding: 0;
    color: #000;
    background: #fff;
    overflow: visible !important;
  }

  .print-header {
    margin-bottom: 10mm;
  }

  .print-title {
    font-size: 18pt;
    font-weight: 700;
    margin-bottom: 4mm;
  }

  .print-meta {
    font-size: 10pt;
    line-height: 1.35;
  }

  .print-summary {
    margin: 8mm 0 10mm;
    font-size: 11pt;
    display: grid;
    gap: 2mm;
  }

  .print-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10pt;
  }

  .print-table th,
  .print-table td {
    border: 1px solid #000;
    padding: 2.5mm 2.5mm;
    vertical-align: top;
  }

  .print-table thead th {
    font-weight: 700;
  }

  .print-table td.num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .print-table td.note {
    white-space: pre-wrap;
    word-break: break-word;
  }
}

@media (max-width: 900px) {
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
