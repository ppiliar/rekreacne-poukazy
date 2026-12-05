<template>
  <div class="page">
    <header class="page-header">
      <div class="controls">
        <Button severity="secondary" outlined :label="'Späť'" @click="back()">
          <template #icon><ArrowLeftIcon class="icon" /></template>
        </Button>
      </div>
      <div class="controls-right">
        <ThemeToggle />
      </div>
    </header>

    <main class="page-main">
      <div class="form-container">
        <h1 class="form-title">Upraviť športový doklad</h1>
        <p v-if="employeeName" class="form-subtitle">
          Zamestnanec: <strong>{{ employeeName }}</strong>
        </p>

        <form @submit.prevent="submit" class="form" novalidate>
          <div class="form-row">
            <label class="form-label" for="dieta_meno">Dieťa – meno</label>
            <InputText id="dieta_meno" v-model="form.dietaMeno" class="form-field" :disabled="loading" />
          </div>

          <div class="form-row">
            <label class="form-label" for="dieta_priezvisko">Dieťa – priezvisko</label>
            <InputText id="dieta_priezvisko" v-model="form.dietaPriezvisko" class="form-field" :disabled="loading" />
          </div>

          <div class="form-row">
            <label class="form-label" for="dieta_datum-input">Dieťa – dátum narodenia</label>
            <div class="field-group">
              <DatePicker
                id="dieta_datum"
                inputId="dieta_datum-input"
                v-model="form.dietaDatumNarodenia"
                class="form-field"
                dateFormat="dd.mm.yy"
                placeholder="dd.mm.rrrr"
                showIcon
                showClear
                showButtonBar
                appendTo="body"
                :disabled="loading"
                :invalid="Boolean(errors.dietaDatumNarodenia)"
                @update:modelValue="errors.dietaDatumNarodenia = ''"
              />
              <small v-if="errors.dietaDatumNarodenia" class="field-error">{{ errors.dietaDatumNarodenia }}</small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="organizacia">Organizácia</label>
            <InputText id="organizacia" v-model="form.organizaciaNazov" class="form-field" :disabled="loading" />
          </div>

          <div class="form-row">
            <label class="form-label" for="obdobie_od-input">Obdobie od</label>
            <div class="field-group">
              <DatePicker
                id="obdobie_od"
                inputId="obdobie_od-input"
                v-model="form.obdobieOd"
                class="form-field"
                dateFormat="dd.mm.yy"
                placeholder="dd.mm.rrrr"
                showIcon
                showClear
                showButtonBar
                appendTo="body"
                :disabled="loading"
                :invalid="Boolean(errors.obdobieOd)"
                @update:modelValue="clearPeriodErrors"
              />
              <small v-if="errors.obdobieOd" class="field-error">{{ errors.obdobieOd }}</small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="obdobie_do-input">Obdobie do</label>
            <div class="field-group">
              <DatePicker
                id="obdobie_do"
                inputId="obdobie_do-input"
                v-model="form.obdobieDo"
                class="form-field"
                dateFormat="dd.mm.yy"
                placeholder="dd.mm.rrrr"
                showIcon
                showClear
                showButtonBar
                appendTo="body"
                :disabled="loading"
                :invalid="Boolean(errors.obdobieDo)"
                @update:modelValue="clearPeriodErrors"
              />
              <small v-if="errors.obdobieDo" class="field-error">{{ errors.obdobieDo }}</small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="clenstvo">Členstvo min. 6 mesiacov</label>
            <div class="checkbox-wrap">
              <Checkbox inputId="clenstvo" v-model="form.clenstvo6m" :binary="true" :disabled="loading" />
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="pobyt">Trvalý pobyt SR</label>
            <div class="checkbox-wrap">
              <Checkbox inputId="pobyt" v-model="form.trvalyPobytSR" :binary="true" :disabled="loading" />
            </div>
          </div>

          <div v-if="eligibilityWarnings.length" class="eligibility-warning" role="alert">
            <strong>Upozornenie k zákonným podmienkam:</strong>
            <ul>
              <li v-for="(warning, idx) in eligibilityWarnings" :key="idx">{{ warning }}</li>
            </ul>
          </div>

          <div class="form-row">
            <label class="form-label" for="suma-input">
              Suma<span class="required-mark" aria-hidden="true">*</span>
            </label>
            <div class="field-group">
              <InputGroup class="form-field">
                <InputNumber
                  id="suma"
                  inputId="suma-input"
                  v-model="form.suma"
                  locale="sk-SK"
                  :useGrouping="false"
                  :minFractionDigits="2"
                  :maxFractionDigits="2"
                  :min="0"
                  :disabled="loading"
                  :invalid="Boolean(errors.suma)"
                  @update:modelValue="errors.suma = ''"
                />
                <InputGroupAddon>€</InputGroupAddon>
              </InputGroup>
              <small v-if="errors.suma" class="field-error">{{ errors.suma }}</small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="preplatene-input">Preplatené (55 %)</label>
            <div class="field-group">
              <InputGroup class="form-field">
                <InputNumber
                  id="preplatene"
                  inputId="preplatene-input"
                  v-model="form.preplatene"
                  locale="sk-SK"
                  :useGrouping="false"
                  :minFractionDigits="2"
                  :maxFractionDigits="2"
                  :min="0"
                  class="readonly-field"
                  readonly
                />
                <InputGroupAddon>€</InputGroupAddon>
              </InputGroup>
              <small class="field-hint">
                Zostávajúci ročný limit za rok {{ form.rok || '-' }}: {{ remainingLimitFormatted }} € z
                {{ maxPreplatenieFormatted }} €
              </small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="datum-input">Dátum</label>
            <div class="field-group">
              <DatePicker
                id="datum"
                inputId="datum-input"
                v-model="form.datum"
                class="form-field"
                dateFormat="dd.mm.yy"
                placeholder="dd.mm.rrrr"
                showIcon
                showClear
                showButtonBar
                appendTo="body"
                :disabled="loading"
                :invalid="Boolean(errors.datum)"
                @update:modelValue="errors.datum = ''"
              />
              <small v-if="errors.datum" class="field-error">{{ errors.datum }}</small>
              <small v-else-if="dateYearMismatch" class="field-hint field-hint--warn">
                Rok v dátume ({{ datumYear }}) sa líši od vybraného roka dokladu ({{ form.rok }}).
              </small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="schvalene-input">Stav</label>
            <Select
              id="schvalene"
              inputId="schvalene-input"
              v-model="form.schvalene"
              :options="schvaleneOptions"
              class="form-field"
              :disabled="loading"
            />
          </div>

          <div class="form-row">
            <label class="form-label" for="poznamka">Poznámka</label>
            <Textarea id="poznamka" v-model="form.poznamka" rows="3" class="form-field" :disabled="loading" autoResize />
          </div>

          <div class="form-row">
            <label class="form-label" for="rok-input">
              Rok<span class="required-mark" aria-hidden="true">*</span>
            </label>
            <div class="field-group">
              <InputNumber
                id="rok"
                inputId="rok-input"
                v-model="form.rok"
                :useGrouping="false"
                :min="1900"
                :max="2100"
                class="form-field"
                :disabled="loading"
                :invalid="Boolean(errors.rok)"
                @update:modelValue="errors.rok = ''"
              />
              <small v-if="errors.rok" class="field-error">{{ errors.rok }}</small>
            </div>
          </div>

          <div class="form-actions">
            <Button type="button" severity="secondary" outlined @click="back()">Zrušiť</Button>
            <Button type="submit" severity="primary" :disabled="submitting || loading" :loading="submitting">Uložiť</Button>
          </div>
        </form>
      </div>
    </main>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft as ArrowLeftIcon } from 'lucide-vue-next'
import { formatDecimal, parseDecimal } from '../utils/numberFormat'
import { parseDate, formatDate } from '../utils/dateFormat'
import { MAX_PREPLATENIE, MAX_PREPLATENIE_CENTS, computePreplatene, fromCents, toCents } from '../utils/money'
import { getSportEligibilityWarnings, validateSportStructure } from '../utils/sportValidation'
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import InputGroup from 'primevue/inputgroup'
import InputGroupAddon from 'primevue/inputgroupaddon'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import type { ApprovalStatus, DokladEditPayload, SportDoklad, UiState } from '../types/models'

export default defineComponent({
  name: 'SportDokladyEdit',
  inject: {
    uiState: { default: null }
  },
  props: {
    compData: {
      type: Object as PropType<DokladEditPayload>,
      required: false
    }
  },
  components: {
    ArrowLeftIcon,
    ThemeToggle,
    Button,
    Checkbox,
    DatePicker,
    Select,
    InputGroup,
    InputGroupAddon,
    InputNumber,
    InputText,
    Textarea
  },
  data(): {
    schvaleneOptions: ApprovalStatus[]
    existingPreplateneSchvaleneSum: number
    existingLoadRequestId: number
    isInitializing: boolean
    loading: boolean
    submitting: boolean
    initialSnapshot: string
    errors: {
      dietaDatumNarodenia: string
      obdobieOd: string
      obdobieDo: string
      suma: string
      datum: string
      rok: string
    }
    form: {
      id: number | null
      zamId: number | null
      dietaMeno: string
      dietaPriezvisko: string
      dietaDatumNarodenia: Date | null
      organizaciaNazov: string
      obdobieOd: Date | null
      obdobieDo: Date | null
      clenstvo6m: boolean
      trvalyPobytSR: boolean
      suma: number | null
      preplatene: number
      datum: Date | null
      schvalene: ApprovalStatus
      poznamka: string
      rok: number | null
    }
  } {
    return {
      schvaleneOptions: ['Schválené', 'Čakajúce', 'Zamietnuté'],
      existingPreplateneSchvaleneSum: 0,
      existingLoadRequestId: 0,
      isInitializing: true,
      loading: true,
      submitting: false,
      initialSnapshot: '',
      errors: {
        dietaDatumNarodenia: '',
        obdobieOd: '',
        obdobieDo: '',
        suma: '',
        datum: '',
        rok: ''
      },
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
    employeeName(): string {
      const state = (this as unknown as { uiState?: UiState | null }).uiState
      const emp = state?.currentEmployee
      const zamId = this.compData?.zamId ?? this.form.zamId
      if (!emp || emp.ID !== Number(zamId)) return ''
      return `${emp.Meno} ${emp.Priezvisko}`.trim()
    },
    preplateneAuto(): number {
      return computePreplatene(this.form.suma, this.existingPreplateneSchvaleneSum, this.form.schvalene)
    },
    eligibilityWarnings(): string[] {
      return getSportEligibilityWarnings(this.form)
    },
    remainingLimitFormatted(): string {
      const remainingCents = Math.max(0, MAX_PREPLATENIE_CENTS - toCents(this.existingPreplateneSchvaleneSum))
      return formatDecimal(fromCents(remainingCents))
    },
    maxPreplatenieFormatted(): string {
      return formatDecimal(MAX_PREPLATENIE)
    },
    datumYear(): number | null {
      const parsed = parseDate(this.form.datum)
      return parsed ? parsed.getFullYear() : null
    },
    dateYearMismatch(): boolean {
      const rok = Number(this.form.rok)
      return Boolean(this.datumYear && Number.isInteger(rok) && rok >= 1900 && rok <= 2100 && this.datumYear !== rok)
    },
    currentSnapshot(): string {
      return JSON.stringify({
        dietaMeno: this.form.dietaMeno,
        dietaPriezvisko: this.form.dietaPriezvisko,
        dietaDatumNarodenia: formatDate(this.form.dietaDatumNarodenia) ?? String(this.form.dietaDatumNarodenia ?? ''),
        organizaciaNazov: this.form.organizaciaNazov,
        obdobieOd: formatDate(this.form.obdobieOd) ?? String(this.form.obdobieOd ?? ''),
        obdobieDo: formatDate(this.form.obdobieDo) ?? String(this.form.obdobieDo ?? ''),
        clenstvo6m: this.form.clenstvo6m,
        trvalyPobytSR: this.form.trvalyPobytSR,
        suma: this.form.suma,
        datum: formatDate(this.form.datum) ?? String(this.form.datum ?? ''),
        schvalene: this.form.schvalene,
        poznamka: this.form.poznamka,
        rok: this.form.rok
      })
    },
    isDirty(): boolean {
      return Boolean(this.initialSnapshot) && this.currentSnapshot !== this.initialSnapshot
    }
  },
  watch: {
    'form.rok'() {
      if (!this.isInitializing) {
        this.loadExistingDoklady()
      }
    },
    preplateneAuto: {
      handler(value: number) {
        this.form.preplatene = value
      },
      immediate: true
    }
  },
  async mounted() {
    await this.load()
  },
  methods: {
    focusField(id: string) {
      this.$nextTick(() => {
        document.getElementById(id)?.focus()
      })
    },
    clearPeriodErrors() {
      this.errors.obdobieOd = ''
      this.errors.obdobieDo = ''
    },
    clearValidationErrors() {
      this.errors.dietaDatumNarodenia = ''
      this.errors.obdobieOd = ''
      this.errors.obdobieDo = ''
      this.errors.suma = ''
      this.errors.datum = ''
      this.errors.rok = ''
    },
    applyValidationError(validationError: string) {
      const suma = parseDecimal(this.form.suma)
      if (!suma || suma <= 0) {
        this.errors.suma = validationError
        this.focusField('suma-input')
        return
      }

      const rok = Number(this.form.rok)
      if (!Number.isInteger(rok) || rok < 1900 || rok > 2100) {
        this.errors.rok = validationError
        this.focusField('rok-input')
        return
      }

      const dateMap: Array<{
        key: 'dietaDatumNarodenia' | 'obdobieOd' | 'obdobieDo' | 'datum'
        inputId: string
      }> = [
        { key: 'dietaDatumNarodenia', inputId: 'dieta_datum-input' },
        { key: 'obdobieOd', inputId: 'obdobie_od-input' },
        { key: 'obdobieDo', inputId: 'obdobie_do-input' },
        { key: 'datum', inputId: 'datum-input' }
      ]

      for (const item of dateMap) {
        const val = this.form[item.key] as unknown
        if (val !== null && val !== undefined && val !== '' && val !== '-' && !formatDate(this.form[item.key])) {
          this.errors[item.key] = validationError
          this.focusField(item.inputId)
          return
        }
      }

      if (validationError.includes('Obdobie')) {
        this.errors.obdobieOd = validationError
        this.errors.obdobieDo = validationError
        this.focusField('obdobie_do-input')
      }
    },
    async loadExistingDoklady() {
      const rok = Number(this.form.rok)
      if (!this.form.zamId || !Number.isInteger(rok) || rok < 1900 || rok > 2100) {
        this.existingPreplateneSchvaleneSum = 0
        return
      }

      const requestId = ++this.existingLoadRequestId
      try {
        const doklady = await invoke<SportDoklad[]>('get_sport_doklady', { zamId: this.form.zamId, rok })
        if (requestId !== this.existingLoadRequestId) return

        const approvedCents = doklady
          .filter(d => d.Schvalene === 'Schválené' && d.ID !== this.form.id)
          .reduce((sum, doc) => sum + toCents(doc.Preplatene), 0)
        this.existingPreplateneSchvaleneSum = fromCents(approvedCents)
      } catch {
        if (requestId !== this.existingLoadRequestId) return
        this.existingPreplateneSchvaleneSum = 0
      }
    },
    async load() {
      this.loading = true
      const payload = this.compData
      const dokladId = payload?.dokladId
      const zamId = payload?.zamId

      if (!dokladId || !zamId) {
        this.isInitializing = false
        this.loading = false
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chýbajú údaje dokladu', life: 4000 })
        return
      }

      this.form.id = dokladId
      this.form.zamId = zamId

      try {
        const doc = await invoke<SportDoklad>('get_sport_doklad', { id: dokladId })

        this.form.dietaMeno = doc.DietaMeno || ''
        this.form.dietaPriezvisko = doc.DietaPriezvisko || ''
        this.form.dietaDatumNarodenia = parseDate(doc.DietaDatumNarodenia)
        this.form.organizaciaNazov = doc.OrganizaciaNazov || ''
        this.form.obdobieOd = parseDate(doc.ObdobieOd)
        this.form.obdobieDo = parseDate(doc.ObdobieDo)
        this.form.clenstvo6m = Number(doc.Clenstvo6M) === 1
        this.form.trvalyPobytSR = Number(doc.TrvalyPobytSR) === 1
        this.form.suma = doc.Suma
        this.form.datum = parseDate(doc.Datum)
        this.form.schvalene = doc.Schvalene || 'Čakajúce'
        this.form.poznamka = doc.Poznamka || ''
        this.form.rok = doc.Rok

        await this.loadExistingDoklady()
        this.initialSnapshot = this.currentSnapshot
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      } finally {
        this.isInitializing = false
        this.loading = false
      }
    },
    async submit() {
      if (this.submitting || this.loading) return

      this.clearValidationErrors()
      const validationError = validateSportStructure(this.form)
      if (validationError) {
        this.applyValidationError(validationError)
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: validationError, life: 3000 })
        return
      }

      const hasEligibilityWarnings = this.form.schvalene === 'Schválené' && this.eligibilityWarnings.length > 0

      this.submitting = true
      try {
        await invoke('update_sport_doklad', {
          id: this.form.id,
          suma: parseDecimal(this.form.suma),
          datum: formatDate(this.form.datum) || '-',
          schvalene: this.form.schvalene,
          poznamka: this.form.poznamka,
          rok: Number(this.form.rok),
          zamId: this.form.zamId,
          dietaMeno: this.form.dietaMeno,
          dietaPriezvisko: this.form.dietaPriezvisko,
          dietaDatumNarodenia: formatDate(this.form.dietaDatumNarodenia) || '',
          organizaciaNazov: this.form.organizaciaNazov,
          obdobieOd: formatDate(this.form.obdobieOd) || '',
          obdobieDo: formatDate(this.form.obdobieDo) || '',
          clenstvo6m: this.form.clenstvo6m ? 1 : 0,
          trvalyPobytSr: this.form.trvalyPobytSR ? 1 : 0
        })

        if (hasEligibilityWarnings) {
          this.$toast.add({
            severity: 'warn',
            summary: 'Upozornenie',
            detail: 'Doklad bol uložený, ale niektoré zákonné podmienky nie sú splnené.',
            life: 4000
          })
        } else {
          this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Doklad bol uložený', life: 2500 })
        }
        this.back(true)
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
      } finally {
        this.submitting = false
      }
    },
    back(force = false) {
      const payload = this.compData
      if (force !== true && this.isDirty && this.$confirm) {
        this.$confirm.require({
          header: 'Neuložené zmeny',
          message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
          acceptLabel: 'Odísť',
          rejectLabel: 'Zostať',
          acceptClass: 'p-button-danger',
          rejectClass: 'p-button-secondary',
          accept: () => {
            this.$emit('switch', 'SportDoklady', payload?.zamId)
          }
        })
        return
      }
      this.$emit('switch', 'SportDoklady', payload?.zamId)
    }
  }
})
</script>

<style scoped>
.form-container {
  max-width: 700px;
}

.form-row {
  grid-template-columns: 220px 1fr;
}

.checkbox-wrap {
  display: flex;
  align-items: center;
  min-height: 38px;
}

@media (max-width: 700px) {
  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
