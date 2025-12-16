<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="primary" @click="back">Späť</Button>
      </div>
      <div class="controls-right">
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="form-container">
        <form @submit.prevent="submit" class="form">
          <div class="form-row">
            <label class="form-label" for="dieta_meno">Dieťa – meno</label>
            <InputText id="dieta_meno" v-model="form.dietaMeno" class="form-field" />
          </div>

          <div class="form-row">
            <label class="form-label" for="dieta_priezvisko">Dieťa – priezvisko</label>
            <InputText id="dieta_priezvisko" v-model="form.dietaPriezvisko" class="form-field" />
          </div>

          <div class="form-row">
            <label class="form-label" for="dieta_datum">Dieťa – dátum narodenia</label>
            <DatePicker
              id="dieta_datum"
              v-model="form.dietaDatumNarodenia"
              class="form-field"
              dateFormat="yy-mm-dd"
              showIcon
              :manualInput="false"
              appendTo="body"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="organizacia">Organizácia</label>
            <InputText id="organizacia" v-model="form.organizaciaNazov" class="form-field" />
          </div>

          <div class="form-row">
            <label class="form-label" for="obdobie_od">Obdobie od</label>
            <DatePicker
              id="obdobie_od"
              v-model="form.obdobieOd"
              class="form-field"
              dateFormat="yy-mm-dd"
              showIcon
              :manualInput="false"
              appendTo="body"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="obdobie_do">Obdobie do</label>
            <DatePicker
              id="obdobie_do"
              v-model="form.obdobieDo"
              class="form-field"
              dateFormat="yy-mm-dd"
              showIcon
              :manualInput="false"
              appendTo="body"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="clenstvo">Členstvo min. 6 mesiacov</label>
            <div class="checkbox-wrap">
              <Checkbox id="clenstvo" v-model="form.clenstvo6m" :binary="true" />
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="pobyt">Trvalý pobyt SR</label>
            <div class="checkbox-wrap">
              <Checkbox id="pobyt" v-model="form.trvalyPobytSR" :binary="true" />
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="suma">Suma</label>
            <InputNumber
              id="suma"
              v-model="form.suma"
              locale="sk-SK"
              :useGrouping="false"
              :minFractionDigits="2"
              :maxFractionDigits="2"
              :min="0"
              class="form-field"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="preplatene">Možné preplatiť</label>
            <InputNumber
              id="preplatene"
              v-model="form.preplatene"
              locale="sk-SK"
              :useGrouping="false"
              :minFractionDigits="2"
              :maxFractionDigits="2"
              :min="0"
              class="form-field"
              readonly
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="datum">Dátum</label>
            <DatePicker
              id="datum"
              v-model="form.datum"
              class="form-field"
              dateFormat="yy-mm-dd"
              showIcon
              :manualInput="false"
              appendTo="body"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="schvalene">Schválené</label>
            <Dropdown id="schvalene" v-model="form.schvalene" :options="schvaleneOptions" class="form-field" />
          </div>

          <div class="form-row">
            <label class="form-label" for="poznamka">Poznámka</label>
            <Textarea id="poznamka" v-model="form.poznamka" rows="3" class="form-field" autoResize />
          </div>

          <div class="form-row">
            <label class="form-label" for="rok">Rok</label>
            <InputNumber id="rok" v-model="form.rok" :useGrouping="false" class="form-field" />
          </div>

          <div class="form-actions">
            <Button type="submit" severity="primary">Uložiť</Button>
            <Button type="button" severity="secondary" @click="back">Zrušiť</Button>
          </div>
        </form>
      </div>
    </main>
  </div>
</template>

<script>
import { invoke } from '@tauri-apps/api/core'
import { parseDecimal } from '../utils/numberFormat'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import Dropdown from 'primevue/dropdown'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'

const MAX_PREPLATENIE = 275
const PREPLATENIE_RATE = 0.55

export default {
  name: 'SportDokladyEdit',
  props: ['compData'],
  components: { ThemeToggle, Button, Checkbox, DatePicker, Dropdown, InputNumber, InputText, Textarea },
  data() {
    return {
      schvaleneOptions: ['Schválené', 'Čakajúce', 'Zamietnuté'],
      existingPreplateneSchvaleneSum: 0,
      form: {
        id: null,
        zamId: null,
        dietaMeno: '',
        dietaPriezvisko: '',
        dietaDatumNarodenia: null,
        organizaciaNazov: '',
        obdobieOd: null,
        obdobieDo: null,
        clenstvo6m: false,
        trvalyPobytSR: true,
        suma: null,
        preplatene: 0,
        datum: null,
        schvalene: 'Čakajúce',
        poznamka: '',
        rok: new Date().getFullYear()
      }
    }
  },
  computed: {
    preplateneAuto() {
      if (this.form.schvalene === 'Zamietnuté') return 0

      const suma = parseDecimal(this.form.suma)
      if (!suma || suma <= 0) return 0

      const requested = this.round2(suma * PREPLATENIE_RATE)
      const remaining = this.round2(Math.max(0, MAX_PREPLATENIE - parseDecimal(this.existingPreplateneSchvaleneSum)))
      return this.round2(Math.min(requested, remaining))
    }
  },
  watch: {
    'form.rok': {
      handler() {
        this.loadExistingDoklady()
      }
    },
    preplateneAuto: {
      handler(value) {
        this.form.preplatene = value
      },
      immediate: true
    }
  },
  async mounted() {
    await this.load()
  },
  methods: {
    round2(value) {
      return Number(Math.round(Number(value) + 'e' + 2) + 'e-' + 2)
    },
    parseDateString(dateStr) {
      if (!dateStr || dateStr === '-') return null
      const d = new Date(dateStr)
      return Number.isNaN(d.getTime()) ? null : d
    },
    async loadExistingDoklady() {
      if (!this.form.zamId || !this.form.rok) {
        this.existingPreplateneSchvaleneSum = 0
        return
      }

      try {
        const doklady = await invoke('get_sport_doklady', { zamId: this.form.zamId, rok: this.form.rok })
        this.existingPreplateneSchvaleneSum = doklady
          .filter(d => d.Schvalene === 'Schválené' && d.ID !== this.form.id)
          .reduce((sum, doc) => sum + parseDecimal(doc.Preplatene), 0)
      } catch {
        this.existingPreplateneSchvaleneSum = 0
      }
    },
    formatDate(dateValue) {
      if (!dateValue) return ''

      const date = dateValue instanceof Date ? dateValue : new Date(dateValue)
      if (Number.isNaN(date.getTime())) return ''

      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return `${year}-${month}-${day}`
    },
    async load() {
      try {
        const payload = this.compData || {}
        const dokladId = payload.dokladId
        const zamId = payload.zamId

        this.form.id = dokladId
        this.form.zamId = zamId

        const doc = await invoke('get_sport_doklad', { id: dokladId })

        this.form.dietaMeno = doc.DietaMeno || ''
        this.form.dietaPriezvisko = doc.DietaPriezvisko || ''
        this.form.dietaDatumNarodenia = this.parseDateString(doc.DietaDatumNarodenia)
        this.form.organizaciaNazov = doc.OrganizaciaNazov || ''
        this.form.obdobieOd = this.parseDateString(doc.ObdobieOd)
        this.form.obdobieDo = this.parseDateString(doc.ObdobieDo)
        this.form.clenstvo6m = Number(doc.Clenstvo6M) === 1
        this.form.trvalyPobytSR = Number(doc.TrvalyPobytSR) === 1
        this.form.suma = doc.Suma
        this.form.datum = this.parseDateString(doc.Datum)
        this.form.schvalene = doc.Schvalene || 'Čakajúce'
        this.form.poznamka = doc.Poznamka || ''
        this.form.rok = doc.Rok

        await this.loadExistingDoklady()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      }
    },
    async submit() {
      if (!this.form.suma || this.form.suma <= 0) {
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platnú sumu', life: 3000 })
        return
      }

      try {
        await invoke('update_sport_doklad', {
          id: this.form.id,
          suma: this.form.suma,
          datum: this.formatDate(this.form.datum) || '-',
          schvalene: this.form.schvalene,
          poznamka: this.form.poznamka,
          rok: this.form.rok,
          zamId: this.form.zamId,
          dietaMeno: this.form.dietaMeno,
          dietaPriezvisko: this.form.dietaPriezvisko,
          dietaDatumNarodenia: this.formatDate(this.form.dietaDatumNarodenia) || '',
          organizaciaNazov: this.form.organizaciaNazov,
          obdobieOd: this.formatDate(this.form.obdobieOd) || '',
          obdobieDo: this.formatDate(this.form.obdobieDo) || '',
          clenstvo6m: this.form.clenstvo6m ? 1 : 0,
          trvalyPobytSr: this.form.trvalyPobytSR ? 1 : 0
        })

        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol uložený', life: 2500 })
        this.back()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
      }
    },
    back() {
      const payload = this.compData || {}
      this.$emit('switch', 'SportDoklady', payload.zamId)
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

.form-container {
  max-width: 700px;
  margin: 40px auto;
  padding: 30px;
  background: var(--app-card-bg);
  border-radius: 4px;
  border: 1px solid var(--app-border-color);
}

.page-header {
  background: var(--app-card-bg);
  color: var(--app-card-color);
  border-bottom: 1px solid var(--app-border-color);
  padding: 0 20px;
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.page-main {
  overflow-y: auto;
  padding: 20px;
}

.controls {
  height: 100%;
  display: flex;
  align-items: center;
}

.controls-right {
  height: 100%;
  display: flex;
  align-items: center;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-row {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 12px;
  align-items: center;
}

.form-label {
  font-weight: 600;
}

.form-field {
  width: 100%;
}

.checkbox-wrap {
  display: flex;
  align-items: center;
  min-height: 42px;
}

.form-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  padding-top: 8px;
}

@media (max-width: 700px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
