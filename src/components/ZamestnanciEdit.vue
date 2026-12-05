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
        <h1 class="form-title">Upraviť zamestnanca</h1>
        <form @submit.prevent="submit" class="form" novalidate>
          <div class="form-row">
            <label class="form-label" for="meno">
              Meno<span class="required-mark" aria-hidden="true">*</span>
            </label>
            <div class="field-group">
              <InputText
                id="meno"
                v-model="form.meno"
                placeholder="Zadajte meno"
                class="form-field"
                :disabled="loading"
                :invalid="Boolean(errors.meno)"
                @update:modelValue="errors.meno = ''"
              />
              <small v-if="errors.meno" class="field-error">{{ errors.meno }}</small>
            </div>
          </div>

          <div class="form-row">
            <label class="form-label" for="priezvisko">
              Priezvisko<span class="required-mark" aria-hidden="true">*</span>
            </label>
            <div class="field-group">
              <InputText
                id="priezvisko"
                v-model="form.priezvisko"
                placeholder="Zadajte priezvisko"
                class="form-field"
                :disabled="loading"
                :invalid="Boolean(errors.priezvisko)"
                @update:modelValue="errors.priezvisko = ''"
              />
              <small v-if="errors.priezvisko" class="field-error">{{ errors.priezvisko }}</small>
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
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { Zamestnanec } from '../types/models'

export default defineComponent({
  name: 'ZamestnanciEdit',
  props: {
    compData: {
      type: [Number, String] as PropType<number | string>,
      required: false
    }
  },
  components: { ArrowLeftIcon, ThemeToggle, Button, InputText },
  data() {
    return {
      loading: true,
      submitting: false,
      initialSnapshot: '',
      errors: {
        meno: '',
        priezvisko: ''
      },
      form: {
        meno: '',
        priezvisko: ''
      }
    }
  },
  computed: {
    currentSnapshot(): string {
      return JSON.stringify(this.form)
    },
    isDirty(): boolean {
      return Boolean(this.initialSnapshot) && this.currentSnapshot !== this.initialSnapshot
    }
  },
  async mounted() {
    await this.loadZamestnanec()
  },
  methods: {
    focusField(id: string) {
      this.$nextTick(() => {
        document.getElementById(id)?.focus()
      })
    },
    async loadZamestnanec() {
      this.loading = true
      const zamId = Number(this.compData)
      if (!Number.isInteger(zamId)) {
        this.loading = false
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      try {
        const zam = await invoke<Zamestnanec>('get_zamestnanec', { id: zamId })
        this.form.meno = zam.Meno
        this.form.priezvisko = zam.Priezvisko
        this.initialSnapshot = this.currentSnapshot
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      } finally {
        this.loading = false
      }
    },
    async submit() {
      if (this.submitting || this.loading) return

      const zamId = Number(this.compData)
      if (!Number.isInteger(zamId)) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Neplatné ID zamestnanca', life: 4000 })
        return
      }

      const meno = (this.form.meno || '').trim()
      const priezvisko = (this.form.priezvisko || '').trim()
      this.errors.meno = meno ? '' : 'Zadajte meno'
      this.errors.priezvisko = priezvisko ? '' : 'Zadajte priezvisko'

      if (!meno || !priezvisko) {
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Vyplňte všetky polia', life: 3000 })
        this.focusField(!meno ? 'meno' : 'priezvisko')
        return
      }

      this.submitting = true
      try {
        await invoke('edit_zamestnanec', {
          id: zamId,
          meno,
          priezvisko
        })
        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
        this.back(true)
      } catch (error) {
        const msg = String(error)
        if (msg.includes('already exists') || msg.includes('QueryReturned')) {
          this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Tento zamestnanec už existuje', life: 3500 })
        } else {
          this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + msg, life: 4000 })
        }
      } finally {
        this.submitting = false
      }
    },
    back(force = false) {
      if (force !== true && this.isDirty && this.$confirm) {
        this.$confirm.require({
          header: 'Neuložené zmeny',
          message: 'Máte neuložené zmeny. Naozaj chcete odísť?',
          acceptLabel: 'Odísť',
          rejectLabel: 'Zostať',
          acceptClass: 'p-button-danger',
          rejectClass: 'p-button-secondary',
          accept: () => {
            this.$emit('switch', 'Zamestnanci')
          }
        })
        return
      }
      this.$emit('switch', 'Zamestnanci')
    }
  }
})
</script>

<style scoped>
.form-container {
  max-width: 500px;
}
</style>
