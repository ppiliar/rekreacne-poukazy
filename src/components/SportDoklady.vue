<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="secondary" :label="'Späť'" @click="back">
          <template #icon><ArrowLeftIcon class="icon" /></template>
        </Button>
        <Button :label="'Pridať doklad'" @click="add">
          <template #icon><PlusIcon class="icon" /></template>
        </Button>
      </div>
      <div class="controls-right">
        <Button :label="'Tlačiť'" @click="printPdf">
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
            <span class="page-badge badge-sport">
              <DumbbellIcon class="badge-icon" /> Športové
            </span>
          </div>
          <div class="stat-row">
            <div class="label">Cena dokladov celkom:</div>
            <div class="value">{{ celkSuma }} €</div>
          </div>
          <div class="stat-row">
            <div class="label">Celkovo preplatené (schválené):</div>
            <div class="value">{{ celkPrepSchvalene }} €</div>
          </div>
          <div class="stat-row">
            <div class="label">Možné preplatiť:</div>
            <div class="value">{{ moznePrep }} €</div>
          </div>
        </div>

        <div class="dashboard dashboard-right">
          <div class="progress-wrap">
            <Knob :modelValue="percent" readonly :size="110" valueTemplate="{value}%" />
            <div class="progress">{{ celkPrepSchvalene }} / 275 €</div>
          </div>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-bar-left">
          <span class="filter-label">Rok:</span>
          <Select
            v-model="rok"
            :options="roky"
            optionLabel="Rok"
            optionValue="Rok"
            class="year-select"
          />
        </div>
      </div>

      <div class="table">
        <DataTable :value="tableData" dataKey="ID" stripedRows showGridlines>
          <Column header="Dieťa" style="width: 160px">
            <template #body="{ data }">{{ dietaFormatter(data) }}</template>
          </Column>
          <Column field="OrganizaciaNazov" header="Organizácia" style="width: 160px" />
          <Column header="Obdobie" style="width: 200px">
            <template #body="{ data }">{{ obdobieFormatter(data) }}</template>
          </Column>
          <Column field="Suma" header="Suma" style="width: 100px" bodyStyle="text-align: right">
            <template #body="{ data }">{{ sumaFormatter(data) }} €</template>
          </Column>
          <Column field="Datum" header="Dátum" style="width: 110px">
            <template #body="{ data }">{{ datumFormatter(data.Datum) }}</template>
          </Column>
          <Column field="Preplatene" header="Preplatené" style="width: 100px" bodyStyle="text-align: right">
            <template #body="{ data }">{{ prepFormatter(data) }} €</template>
          </Column>
          <Column field="Schvalene" header="Stav" style="width: 100px" />
          <Column field="Poznamka" header="Poznámka" />
          <Column header="Akcie" style="width: 100px" bodyStyle="text-align:right">
            <template #body="{ data }">
              <div class="row-actions">
                <Button severity="warn" rounded text @click.stop="edit(data.ID)">
                  <template #icon><PencilIcon class="icon" /></template>
                </Button>
                <Button severity="danger" rounded text @click.stop="remove(data.ID)">
                  <template #icon><Trash2Icon class="icon" /></template>
                </Button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
    </main>

    <!-- Print / PDF layout (hidden on screen; visible only in print) -->
    <section class="print-only" aria-hidden="true">
      <div class="print-header">
        <div class="print-title">Športová činnosť dieťaťa – doklady</div>
        <div class="print-meta">
          <div><strong>Zamestnanec:</strong> {{ zamestnanec.Meno }} {{ zamestnanec.Priezvisko }}</div>
          <div><strong>Rok:</strong> {{ rok }}</div>
          <div><strong>Vytvorené:</strong> {{ printCreatedAt }}</div>
        </div>
      </div>

      <div class="print-summary">
        <div><strong>Cena dokladov celkom:</strong> {{ celkSuma }} €</div>
        <div><strong>Celkovo preplatené (schválené):</strong> {{ celkPrepSchvalene }} €</div>
        <div><strong>Možné preplatiť:</strong> {{ moznePrep }} €</div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th style="width: 18%">Dieťa</th>
            <th style="width: 18%">Organizácia</th>
            <th style="width: 16%">Obdobie</th>
            <th style="width: 12%">Suma</th>
            <th style="width: 12%">Dátum</th>
            <th style="width: 12%">Preplatené</th>
            <th style="width: 12%">Schválené</th>
            <th>Poznámka</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="doc in tableData" :key="doc.ID">
            <td>{{ dietaFormatter(doc) }}</td>
            <td>{{ doc.OrganizaciaNazov }}</td>
            <td>{{ obdobieFormatter(doc) }}</td>
            <td class="num">{{ sumaFormatter(doc) }} €</td>
            <td>{{ doc.Datum }}</td>
            <td class="num">{{ prepFormatter(doc) }} €</td>
            <td>{{ doc.Schvalene }}</td>
            <td class="note">{{ doc.Poznamka }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<script>
import { invoke } from '@tauri-apps/api/core'
import {
  ArrowLeft as ArrowLeftIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Printer as PrinterIcon,
  Trash2 as Trash2Icon,
  Dumbbell as DumbbellIcon
} from 'lucide-vue-next'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Select from 'primevue/select'
import Knob from 'primevue/knob'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'
import { formatDateDisplay, formatDateRange } from '../utils/dateFormat'

const MAX_PREPLATENIE = 275

export default {
  name: 'SportDoklady',
  props: ['compData'],
  components: {
    ArrowLeftIcon,
    PlusIcon,
    PrinterIcon,
    PencilIcon,
    Trash2Icon,
    DumbbellIcon,
    ThemeToggle,
    Button,
    DataTable,
    Column,
    Select,
    Knob
  },
  data() {
    return {
      zamestnanec: {},
      tableData: [],
      rok: this.getCurrentYear(),
      roky: [],
      celkSuma: 0,
      celkPrepSchvalene: 0,
      printCreatedAt: ''
    }
  },
  computed: {
    moznePrep() {
      return formatDecimal(Math.max(0, MAX_PREPLATENIE - parseDecimal(this.celkPrepSchvalene)))
    },
    percent() {
      const prep = parseDecimal(this.celkPrepSchvalene)
      return Math.floor((prep / MAX_PREPLATENIE) * 100)
    }
  },
  watch: {
    rok() {
      this.updateTable()
    }
  },
  async mounted() {
    await this.loadData()

    window.addEventListener('afterprint', this.onAfterPrint)
  },
  beforeUnmount() {
    window.removeEventListener('afterprint', this.onAfterPrint)
  },
  methods: {
    async loadData() {
      try {
        this.zamestnanec = await invoke('get_zamestnanec', { id: this.compData })
        await this.loadRoky()
        await this.updateTable()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      }
    },
    async loadRoky() {
      try {
        this.roky = await invoke('get_sport_roky')
        const currentYear = this.getCurrentYear()
        if (!this.roky.find(r => r.Rok === currentYear)) {
          this.roky.unshift({ Rok: currentYear })
        }
      } catch (error) {
        this.roky = [{ Rok: this.getCurrentYear() }]
      }
    },
    async updateTable() {
      try {
        this.tableData = await invoke('get_sport_doklady', { zamId: this.compData, rok: this.rok })
        this.calculateTotals()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní dokladov: ' + error, life: 4000 })
      }
    },
    calculateTotals() {
      this.celkSuma = formatDecimal(this.tableData.reduce((sum, doc) => sum + parseDecimal(doc.Suma), 0))
      this.celkPrepSchvalene = formatDecimal(
        this.tableData
          .filter(doc => doc.Schvalene === 'Schválené')
          .reduce((sum, doc) => sum + parseDecimal(doc.Preplatene), 0)
      )
    },
    back() {
      this.$emit('switch', 'Zamestnanci')
    },
    add() {
      this.$emit('switch', 'SportDokladyAdd', this.compData)
    },
    edit(id) {
      this.$emit('switch', 'SportDokladyEdit', { zamId: this.compData, dokladId: id })
    },
    remove(id) {
      const dokladId = Number(id)
      if (!Number.isInteger(dokladId)) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID dokladu', life: 4000 })
        return
      }

      this.$confirm.require({
        header: 'Potvrdenie',
        message: 'Naozaj odstrániť tento doklad? ',
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        rejectClass: 'p-button-secondary',
        accept: async () => {
          try {
            await invoke('remove_sport_doklad', { id: dokladId })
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
      // no-op
    },
    getCurrentYear() {
      return new Date().getFullYear()
    },
    dietaFormatter(row) {
      const meno = (row.DietaMeno || '').trim()
      const priezvisko = (row.DietaPriezvisko || '').trim()
      return `${meno} ${priezvisko}`.trim() || '-'
    },
    obdobieFormatter(row) {
      return formatDateRange(row.ObdobieOd, row.ObdobieDo)
    },
    datumFormatter(datum) {
      return formatDateDisplay(datum)
    },
    sumaFormatter(row) {
      return formatDecimal(row.Suma)
    },
    prepFormatter(row) {
      return formatDecimal(row.Preplatene)
    }
  }
}
</script>

<style scoped>
.page {
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
}

.page-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 13px;
  font-weight: 600;
}

.badge-icon {
  width: 16px;
  height: 16px;
}

.badge-sport {
  background: rgba(59, 130, 246, 0.15);  
  color: #3b82f6;
  border: 1px solid rgba(59, 130, 246, 0.3);
}

.dashboard {
  min-height: 140px;
  height: auto;
  padding: 10px 20px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: 4px;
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
  margin-top: 20px;
  padding: 12px 16px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: 4px;
}

.filter-bar-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.filter-label {
  font-weight: 600;
  font-size: 14px;
}

.year-select {
  width: 120px;
}

.table {
  margin-top: 12px;
  padding: 20px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: 4px;
}

.progress {
  padding: 20px;
  text-align: center;
  font-size: 16px;
}

.page-header {
  background: var(--app-card-bg);
  color: var(--app-card-color);
  border-bottom: 1px solid var(--app-border-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 20px;
  min-height: 60px;
}

.controls {
  display: flex;
  gap: 10px;
}

.controls-right {
  display: flex;
  gap: 10px;
}

.page-main {
  overflow-y: auto;
  padding: 20px;
}

.table-controls-header {
  display: flex;
  justify-content: flex-end;
  width: 100%;
}

.year-select {
  width: 140px;
}

.row-actions {
  display: inline-flex;
  justify-content: flex-end;
  gap: 8px;
}

.progress-wrap {
  display: flex;
  align-items: center;
  gap: 18px;
}

.icon {
  width: 18px;
  height: 18px;
}

.print-only {
  display: none;
}

@media print {
  .page {
    height: auto;
  }

  .page-header,
  .page-main {
    display: none !important;
  }

  .print-only {
    display: block;
    padding: 16mm;
    color: #000;
    background: #fff;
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

  @page {
    size: A4;
    margin: 0;
  }
}

@media (max-width: 900px) {
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
