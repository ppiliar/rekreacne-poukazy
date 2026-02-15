<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="secondary" :label="'Späť'" @click="back">
          <template #icon><ArrowLeftIcon class="icon" /></template>
        </Button>
      </div>
      <div class="controls-right">
        <Button :label="'Tlačiť'" @click="printPdf" :disabled="!reportData.length">
          <template #icon><PrinterIcon class="icon" /></template>
        </Button>
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="filters-container">
        <h2 class="form-title">Reporty</h2>
        
        <div class="filter-section">
          <div class="filter-row">
            <label class="filter-label">Typ dokumentu</label>
            <Select
              v-model="docType"
              :options="docTypeOptions"
              optionLabel="label"
              optionValue="value"
              class="filter-field"
            />
          </div>
        </div>

        <div class="filter-divider"></div>

        <div class="filter-section">
          <div class="period-grid">
            <div class="filter-row">
              <label class="filter-label">Obdobie</label>
              <Select
                v-model="periodType"
                :options="periodTypeOptions"
                optionLabel="label"
                optionValue="value"
                class="filter-field"
              />
            </div>

            <div class="filter-row">
              <label class="filter-label">Rok</label>
              <Select
                v-model="rok"
                :options="roky"
                optionLabel="Rok"
                optionValue="Rok"
                class="filter-field"
              />
            </div>

            <Transition name="slide-fade">
              <div v-if="periodType === 'monthly'" class="filter-row">
                <label class="filter-label">Mesiac</label>
                <Select
                  v-model="mesiac"
                  :options="mesiace"
                  optionLabel="label"
                  optionValue="value"
                  class="filter-field"
                />
              </div>
            </Transition>
          </div>
        </div>

      </div>

      <div v-if="reportData.length" class="table">
        <DataTable :value="reportData" dataKey="ID" stripedRows showGridlines>
          <Column field="Priezvisko" header="Priezvisko" sortable style="width: 180px" />
          <Column field="Meno" header="Meno" sortable style="width: 180px" />
          <Column field="TotalPreplatene" header="Preplatené" style="width: 140px">
            <template #body="{ data }">{{ formatDecimal(data.TotalPreplatene) }} €</template>
          </Column>
          <Column field="DokladyCount" header="Počet dokladov" style="width: 140px" />
        </DataTable>

        <div class="totals-row">
          <strong>Celkom: {{ formatDecimal(totalPreplatene) }} €</strong>
          <span class="total-count">({{ reportData.length }} zamestnancov)</span>
        </div>
      </div>

      <div v-else-if="reportGenerated" class="empty-message">
        Žiadne dáta pre vybrané obdobie.
      </div>
    </main>

    <!-- Print layout -->
    <section class="print-only" aria-hidden="true">
      <div class="print-header">
        <div class="print-title">{{ printTitle }}</div>
        <div class="print-meta">
          <div><strong>Obdobie:</strong> {{ printPeriod }}</div>
          <div><strong>Vytvorené:</strong> {{ printCreatedAt }}</div>
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th style="width: 30%">Priezvisko</th>
            <th style="width: 30%">Meno</th>
            <th style="width: 20%">Preplatené</th>
            <th style="width: 20%">Počet dokladov</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in reportData" :key="row.ID">
            <td>{{ row.Priezvisko }}</td>
            <td>{{ row.Meno }}</td>
            <td class="num">{{ formatDecimal(row.TotalPreplatene) }} €</td>
            <td class="num">{{ row.DokladyCount }}</td>
          </tr>
          <tr class="print-total-row">
            <td colspan="2"><strong>Celkom</strong></td>
            <td class="num"><strong>{{ formatDecimal(totalPreplatene) }} €</strong></td>
            <td class="num"><strong>{{ reportData.length }}</strong></td>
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
  Printer as PrinterIcon
} from 'lucide-vue-next'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Select from 'primevue/select'
import { formatDecimal } from '../utils/numberFormat'

export default {
  name: 'Reports',
  components: {
    ArrowLeftIcon,
    PrinterIcon,
    ThemeToggle,
    Button,
    DataTable,
    Column,
    Select
  },
  watch: {
    docType() {
      this.generateReport()
    },
    periodType() {
      this.generateReport()
    },
    rok() {
      this.generateReport()
    },
    mesiac() {
      if (this.periodType === 'monthly') {
        this.generateReport()
      }
    }
  },
  data() {
    return {
      docType: 'doklady',
      docTypeOptions: [
        { label: 'Rekreačné doklady', value: 'doklady' },
        { label: 'Športové doklady', value: 'sport' }
      ],
      periodType: 'yearly',
      periodTypeOptions: [
        { label: 'Ročný', value: 'yearly' },
        { label: 'Mesačný', value: 'monthly' }
      ],
      rok: new Date().getFullYear(),
      roky: [],
      mesiac: new Date().getMonth() + 1,
      mesiace: [
        { label: 'Január', value: 1 },
        { label: 'Február', value: 2 },
        { label: 'Marec', value: 3 },
        { label: 'Apríl', value: 4 },
        { label: 'Máj', value: 5 },
        { label: 'Jún', value: 6 },
        { label: 'Júl', value: 7 },
        { label: 'August', value: 8 },
        { label: 'September', value: 9 },
        { label: 'Október', value: 10 },
        { label: 'November', value: 11 },
        { label: 'December', value: 12 }
      ],
      reportData: [],
      reportGenerated: false,
      printCreatedAt: ''
    }
  },
  computed: {
    totalPreplatene() {
      return this.reportData.reduce((sum, row) => sum + row.TotalPreplatene, 0)
    },
    printTitle() {
      const docLabel = this.docType === 'doklady' ? 'Rekreačné doklady' : 'Športové doklady'
      const periodLabel = this.periodType === 'yearly' ? 'Ročný report' : 'Mesačný report'
      return `${periodLabel} – ${docLabel}`
    },
    printPeriod() {
      if (this.periodType === 'yearly') {
        return `Rok ${this.rok}`
      }
      const mesiacLabel = this.mesiace.find(m => m.value === this.mesiac)?.label || ''
      return `${mesiacLabel} ${this.rok}`
    }
  },
  async mounted() {
    await this.loadRoky()
    await this.generateReport()
  },
  methods: {
    formatDecimal,
    async loadRoky() {
      try {
        const [dokladyRoky, sportRoky] = await Promise.all([
          invoke('get_roky'),
          invoke('get_sport_roky')
        ])

        const dataYears = new Set([
          ...dokladyRoky.map(r => r.Rok),
          ...sportRoky.map(r => r.Rok)
        ])

        // Merge and dedupe years from both sources
        const allYears = new Set([
          ...dataYears,
          new Date().getFullYear()
        ])

        this.roky = Array.from(allYears)
          .sort((a, b) => b - a)
          .map(rok => ({ Rok: rok }))

        if (!dataYears.has(this.rok) && dataYears.size > 0) {
          this.rok = Math.max(...Array.from(dataYears))
        }
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní rokov: ' + error, life: 4000 })
      }
    },
    async generateReport() {
      try {
        let command
        let params

        if (this.periodType === 'yearly') {
          command = this.docType === 'doklady' ? 'get_yearly_doklady_report' : 'get_yearly_sport_report'
          params = { rok: this.rok }
        } else {
          command = this.docType === 'doklady' ? 'get_monthly_doklady_report' : 'get_monthly_sport_report'
          params = { rok: this.rok, mesiac: this.mesiac }
        }
        console.log(command, params)
        this.reportData = await invoke(command, params)
        this.reportGenerated = true
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri generovaní reportu: ' + error, life: 4000 })
      }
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
    back() {
      this.$emit('switch', 'Zamestnanci')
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

.filters-container {
  max-width: 600px;
  margin: 0 auto 20px;
  padding: 30px;
  background: var(--app-card-bg);
  border-radius: 8px;
  border: 1px solid var(--app-border-color);
}

.form-title {
  margin: 0 0 24px 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--app-card-color);
}

.filter-section {
  margin-bottom: 8px;
}

.filter-divider {
  height: 1px;
  background: var(--app-border-color);
  margin: 20px 0;
}

.period-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.filter-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filter-label {
  font-weight: 600;
  font-size: 14px;
  color: var(--p-text-muted-color);
}

.filter-field {
  width: 100%;
}

/* Transition for month selector */
.slide-fade-enter-active {
  transition: all 0.2s ease-out;
}

.slide-fade-leave-active {
  transition: all 0.15s ease-in;
}

.slide-fade-enter-from,
.slide-fade-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.table {
  padding: 20px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border-color);
  border-radius: 4px;
}

.totals-row {
  margin-top: 16px;
  padding: 12px;
  background: var(--p-content-hover-background);
  border: 1px solid var(--app-border-color);
  border-radius: 4px;
  display: flex;
  gap: 12px;
  align-items: center;
}

.total-count {
  color: var(--p-text-muted-color);
  font-size: 14px;
}

.empty-message {
  text-align: center;
  padding: 40px;
  color: var(--p-text-muted-color);
  font-size: 16px;
}

.icon {
  width: 18px;
  height: 18px;
}

.print-only {
  display: none;
}

@media print {
  html,
  body {
    height: auto !important;
    overflow: visible !important;
  }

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

  .print-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10pt;
    table-layout: fixed;
    page-break-inside: auto;
  }

  .print-table thead {
    display: table-header-group;
  }

  .print-table tr {
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: auto;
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

  .print-total-row td {
    border-top: 2px solid #000;
  }

  @page {
    size: A4;
    margin: 12mm;
  }
}
</style>
