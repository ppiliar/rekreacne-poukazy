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
            <Dropdown
              id="schvalene"
              v-model="form.schvalene"
              :options="schvaleneOptions"
              class="form-field"
            />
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
            <Button type="submit" severity="primary">Pridať</Button>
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
import DatePicker from 'primevue/datepicker'
import Dropdown from 'primevue/dropdown'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'

const MAX_PREPLATENIE = 275
const PREPLATENIE_RATE = 0.55

export default {
  name: 'DokladyAdd',
  props: ['compData'],
  components: { ThemeToggle, Button, DatePicker, Dropdown, InputNumber, Textarea },
  data() {
    return {
      schvaleneOptions: ['Schválené', 'Čakajúce', 'Zamietnuté'],
      existingPreplateneSum: 0,
      form: {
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
      const remaining = this.round2(Math.max(0, MAX_PREPLATENIE - parseDecimal(this.existingPreplateneSum)))
      return this.round2(Math.min(requested, remaining))
    }
  },
  watch: {
    'form.rok': {
      handler() {
        this.loadExistingDoklady()
      },
      immediate: true
    },
    preplateneAuto: {
      handler(value) {
        this.form.preplatene = value
      },
      immediate: true
    }
  },
  async mounted() {
    await this.loadExistingDoklady()
  },
  methods: {
    round2(value) {
      return Number(Math.round(Number(value) + 'e' + 2) + 'e-' + 2)
    },
    async loadExistingDoklady() {
      try {
        const doklady = await invoke('get_doklady', { zamId: this.compData, rok: this.form.rok })
        this.existingPreplateneSum = doklady.reduce((sum, doc) => sum + parseDecimal(doc.Preplatene), 0)
      } catch (error) {
        // Keep best-effort UX; if loading fails we default to 0 so the form stays usable.
        this.existingPreplateneSum = 0
      }
    },
    formatDate(dateValue) {
      if (!dateValue) return null

      const date = dateValue instanceof Date ? dateValue : new Date(dateValue)
      if (Number.isNaN(date.getTime())) return null

      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return `${year}-${month}-${day}`
    },
    async submit() {
      if (!this.form.suma || this.form.suma <= 0) {
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platnú sumu', life: 3000 })
        return
      }

      try {
        await invoke('add_doklad', {
          suma: this.form.suma,
          preplatene: this.form.preplatene,
          datum: this.formatDate(this.form.datum) || '-',
          schvalene: this.form.schvalene,
          poznamka: this.form.poznamka,
          rok: this.form.rok,
          zamId: this.compData
        })
        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol pridaný', life: 2500 })
        this.back()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri pridávaní: ' + error, life: 4000 })
      }
    },
    back() {
      this.$emit('switch', 'Doklady', this.compData)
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
  max-width: 600px;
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
  grid-template-columns: 150px 1fr;
  gap: 12px;
  align-items: center;
}

.form-label {
  font-weight: 600;
}

.form-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  padding-top: 8px;
}

.form-field {
  width: 100%;
}

@media (max-width: 640px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
