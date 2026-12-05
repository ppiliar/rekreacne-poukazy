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
        <h1 class="form-title">Upraviť doklad</h1>
        <p v-if="employeeName" class="form-subtitle">
          Zamestnanec: <strong>{{ employeeName }}</strong>
        </p>

        <form @submit.prevent="submit" class="form" novalidate>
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
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import InputGroup from 'primevue/inputgroup'
import InputGroupAddon from 'primevue/inputgroupaddon'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import type { ApprovalStatus, Doklad, DokladEditPayload, UiState } from '../types/models'

export default defineComponent({
  name: 'DokladyEdit',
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
    DatePicker,
    Select,
    InputGroup,
    InputGroupAddon,
    InputNumber,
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
      suma: string
      datum: string
      rok: string
    }
    form: {
      id: number | null
      zamId: number | null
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
        suma: '',
        datum: '',
        rok: ''
      },
      form: {
        id: null,
        zamId: null,
        suma: 0,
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
    await this.loadDoklad()
  },
  methods: {
    focusField(id: string) {
      this.$nextTick(() => {
        document.getElementById(id)?.focus()
      })
    },
    async loadExistingDoklady() {
      const rok = Number(this.form.rok)
      if (!this.form.zamId || !Number.isInteger(rok) || rok < 1900 || rok > 2100) {
        this.existingPreplateneSchvaleneSum = 0
        return
      }

      const requestId = ++this.existingLoadRequestId
      try {
        const doklady = await invoke<Doklad[]>('get_doklady', { zamId: this.form.zamId, rok })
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
    async loadDoklad() {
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
        const doklad = await invoke<Doklad>('get_doklad', { id: dokladId })
        this.form.suma = doklad.Suma
        this.form.datum = parseDate(doklad.Datum)
        this.form.schvalene = doklad.Schvalene || 'Čakajúce'
        this.form.poznamka = doklad.Poznamka || ''
        this.form.rok = doklad.Rok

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

      this.errors.suma = ''
      this.errors.datum = ''
      this.errors.rok = ''

      const suma = parseDecimal(this.form.suma)
      if (!suma || suma <= 0) {
        this.errors.suma = 'Zadajte platnú sumu väčšiu ako 0'
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platnú sumu', life: 3000 })
        this.focusField('suma-input')
        return
      }

      const rawDatum = this.form.datum as unknown
      if (rawDatum !== null && rawDatum !== undefined && rawDatum !== '' && rawDatum !== '-' && !formatDate(this.form.datum)) {
        this.errors.datum = 'Zadajte platný dátum (dd.mm.rrrr)'
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný dátum', life: 3000 })
        this.focusField('datum-input')
        return
      }

      const rok = Number(this.form.rok)
      if (!Number.isInteger(rok) || rok < 1900 || rok > 2100) {
        this.errors.rok = 'Zadajte platný rok (1900 – 2100)'
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Zadajte platný rok (1900 – 2100)', life: 3000 })
        this.focusField('rok-input')
        return
      }

      this.submitting = true
      try {
        await invoke('update_doklad', {
          id: this.form.id,
          suma,
          datum: formatDate(this.form.datum) || '-',
          schvalene: this.form.schvalene,
          poznamka: this.form.poznamka,
          rok
        })
        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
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
            this.$emit('switch', 'Doklady', payload?.zamId)
          }
        })
        return
      }
      this.$emit('switch', 'Doklady', payload?.zamId)
    }
  }
})
</script>
