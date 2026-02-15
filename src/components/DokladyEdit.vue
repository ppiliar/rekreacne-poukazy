<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="secondary" @click="back">Späť</Button>
      </div>
      <div class="controls-right">
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="form-container">
        <h2 class="form-title">Upraviť doklad</h2>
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
            <label class="form-label" for="preplatene">Preplatené</label>
            <InputNumber
              id="preplatene"
              v-model="form.preplatene"
              locale="sk-SK"
              :useGrouping="false"
              :minFractionDigits="2"
              :maxFractionDigits="2"
              :min="0"
              class="form-field"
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
            <Select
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
            <Button type="button" severity="secondary" @click="back">Zrušiť</Button>
            <Button type="submit" severity="primary">Uložiť</Button>
          </div>
        </form>
      </div>
    </main>
  </div>
</template>

<script>
import { invoke } from '@tauri-apps/api/core'
import { parseDate, formatDate } from '../utils/dateFormat'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'

export default {
  name: 'DokladyEdit',
  props: ['compData'],
  components: { ThemeToggle, Button, DatePicker, Select, InputNumber, Textarea },
  data() {
    return {
      schvaleneOptions: ['Schválené', 'Čakajúce', 'Zamietnuté'],
      form: {
        suma: 0,
        preplatene: 0,
        datum: null,
        schvalene: '',
        poznamka: '',
        rok: 0
      }
    }
  },
  async mounted() {
    await this.loadDoklad()
  },
  methods: {
    async loadDoklad() {
      try {
        const doklad = await invoke('get_doklad', { id: this.compData.dokladId })
        this.form.suma = doklad.Suma
        this.form.preplatene = doklad.Preplatene
        this.form.datum = parseDate(doklad.Datum)
        this.form.schvalene = doklad.Schvalene
        this.form.poznamka = doklad.Poznamka
        this.form.rok = doklad.Rok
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
        await invoke('update_doklad', {
          id: this.compData.dokladId,
          suma: this.form.suma,
          preplatene: this.form.preplatene,
          datum: formatDate(this.form.datum) || '-',
          schvalene: this.form.schvalene,
          poznamka: this.form.poznamka,
          rok: this.form.rok
        })
        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
        this.back()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
      }
    },
    back() {
      this.$emit('switch', 'Doklady', this.compData.zamId)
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

.form-title {
  margin: 0 0 24px 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--app-card-color);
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
