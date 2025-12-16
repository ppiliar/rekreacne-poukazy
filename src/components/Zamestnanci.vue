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
        <Button class="control-button" :label="'Tlačiť'" @click="printAllPdf">
          <template #icon>
            <PrinterIcon class="icon" />
          </template>
        </Button>
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="table">
        <DataTable
          :value="filteredZamestnanci"
          dataKey="ID"
          sortField="Priezvisko"
          :sortOrder="1"
          stripedRows
          showGridlines
        >
          <Column field="Meno" header="Meno" sortable style="width: 180px" />
          <Column field="Priezvisko" header="Priezvisko" sortable style="width: 180px" />
          <Column header="" style="width: 320px" bodyStyle="text-align:right">
            <template #header>
              <InputText v-model="search" placeholder="Vyhľadať" class="search-input" />
            </template>
            <template #body="{ data }">
              <div class="row-actions">
                <Button severity="primary" rounded text @click="doklady(data.ID)">
                  <template #icon><FileTextIcon class="icon" /></template>
                </Button>
                <Button severity="info" rounded text @click="sportDoklady(data.ID)">
                  <template #icon><DumbbellIcon class="icon" /></template>
                </Button>
                <Button severity="warn" rounded text @click="edit(data.ID)">
                  <template #icon><PencilIcon class="icon" /></template>
                </Button>
                <Button severity="danger" rounded text @click="remove(data.ID)">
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
        <div class="print-title">Rekreačné poukazy – súhrnný report</div>
        <div class="print-meta">
          <div><strong>Rok:</strong> {{ reportYear }}</div>
          <div><strong>Vytvorené:</strong> {{ reportCreatedAt }}</div>
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th>Zamestnanec</th>
            <th style="width: 18%">Cena zájazdov</th>
            <th style="width: 18%">Preplatené</th>
            <th style="width: 18%">Možné preplatiť</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in reportRows" :key="row.id">
            <td>{{ row.name }}</td>
            <td class="num">{{ row.totalSuma }} €</td>
            <td class="num">{{ row.totalPreplatene }} €</td>
            <td class="num">{{ row.remaining }} €</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th>SPOLU</th>
            <th class="num">{{ reportTotals.totalSuma }} €</th>
            <th class="num">{{ reportTotals.totalPreplatene }} €</th>
            <th class="num">{{ reportTotals.remaining }} €</th>
          </tr>
        </tfoot>
      </table>
    </section>
  </div>
</template>

<script>
import { invoke } from '@tauri-apps/api/core'
import {
  Dumbbell as DumbbellIcon,
  FileText as FileTextIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Printer as PrinterIcon,
  Trash2 as Trash2Icon
} from 'lucide-vue-next'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'

const MAX_PREPLATENIE = 275

export default {
  name: 'Zamestnanci',
  components: {
    PlusIcon,
    PrinterIcon,
    FileTextIcon,
    DumbbellIcon,
    PencilIcon,
    Trash2Icon,
    ThemeToggle,
    Button,
    DataTable,
    Column,
    InputText
  },
  data() {
    return {
      zamestnanci: [],
      search: '',
      reportYear: new Date().getFullYear(),
      reportCreatedAt: '',
      reportRows: [],
      reportTotals: {
        totalSuma: formatDecimal(0),
        totalPreplatene: formatDecimal(0),
        remaining: formatDecimal(0)
      }
    }
  },
  computed: {
    filteredZamestnanci() {
      return this.zamestnanci.filter(data =>
        !this.search ||
        data.Priezvisko.toLowerCase().includes(this.search.toLowerCase()) ||
        data.Meno.toLowerCase().includes(this.search.toLowerCase())
      )
    }
  },
  async mounted() {
    await this.loadZamestnanci()
  },
  methods: {
    async loadZamestnanci() {
      try {
        this.zamestnanci = await invoke('get_zamestnanci')
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní zamestnancov: ' + error, life: 4000 })
      }
    },
    add() {
      this.$emit('switch', 'ZamestnanciAdd')
    },
    edit(id) {
      this.$emit('switch', 'ZamestnanciEdit', id)
    },
    remove(id) {
      const zam = this.zamestnanci.find(z => z.ID === id)
      const name = zam ? `${zam.Meno} ${zam.Priezvisko}` : 'zamestnanca'

      this.$confirm.require({
        header: 'Potvrdenie',
        message: `Naozaj odstrániť ${name}?`,
        acceptLabel: 'Áno',
        rejectLabel: 'Nie',
        accept: async () => {
          try {
            await invoke('remove_zamestnanec', { id })
            await this.loadZamestnanci()
            this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zamestnanec bol odstránený', life: 2500 })
          } catch (error) {
            this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri odstraňovaní: ' + error, life: 4000 })
          }
        }
      })
    },
    doklady(id) {
      this.$emit('switch', 'Doklady', id)
    },
    sportDoklady(id) {
      this.$emit('switch', 'SportDoklady', id)
    },
    async loadReportRows() {
      const zamestnanci = await invoke('get_zamestnanci')

      const rows = await Promise.all(
        zamestnanci.map(async z => {
          const doklady = await invoke('get_doklady', { zamId: z.ID, rok: this.reportYear })

          const totalSumaNumber = doklady.reduce((sum, doc) => sum + parseDecimal(doc.Suma), 0)
          const totalPreplateneNumber = doklady.reduce((sum, doc) => sum + parseDecimal(doc.Preplatene), 0)
          const remainingNumber = Math.max(0, MAX_PREPLATENIE - totalPreplateneNumber)

          return {
            id: z.ID,
            name: `${z.Meno} ${z.Priezvisko}`,
            totalSuma: formatDecimal(totalSumaNumber),
            totalPreplatene: formatDecimal(totalPreplateneNumber),
            remaining: formatDecimal(remainingNumber)
          }
        })
      )

      rows.sort((a, b) => a.name.localeCompare(b.name, 'sk-SK'))
      this.reportRows = rows

      const totalSumaNumber = rows.reduce((sum, r) => sum + parseDecimal(r.totalSuma), 0)
      const totalPreplateneNumber = rows.reduce((sum, r) => sum + parseDecimal(r.totalPreplatene), 0)
      const remainingNumber = rows.reduce((sum, r) => sum + parseDecimal(r.remaining), 0)

      this.reportTotals = {
        totalSuma: formatDecimal(totalSumaNumber),
        totalPreplatene: formatDecimal(totalPreplateneNumber),
        remaining: formatDecimal(remainingNumber)
      }
    },
    async printAllPdf() {
      try {
        this.reportCreatedAt = new Intl.DateTimeFormat('sk-SK', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }).format(new Date())

        await this.loadReportRows()
        await this.$nextTick()
        window.print()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri reporte: ' + error, life: 4000 })
      }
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

.table {
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid var(--app-border-color);
}

.page-header {
  background: var(--app-card-bg);
  color: var(--app-card-color);
  border-bottom: 1px solid var(--app-border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  min-height: 60px;
}

.control-button {
  min-height: 2.5rem;
}

.controls {
  height: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
}

.controls-right {
  height: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
}

.page-main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px;
}

.row-actions {
  display: inline-flex;
  justify-content: flex-end;
  gap: 8px;
}

.search-input {
  width: 200px;
}

.icon {
  width: 18px;
  height: 18px;
}

.print-only {
  display: none;
}

@media print {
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

  @page {
    size: A4;
    margin: 0;
  }
}
</style>
