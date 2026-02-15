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
        <h2 class="form-title">Upraviť zamestnanca</h2>
        <form @submit.prevent="submit" class="form">
          <div class="form-row">
            <label class="form-label" for="meno">Meno</label>
            <InputText id="meno" v-model="form.meno" placeholder="Zadajte meno" class="form-field" />
          </div>

          <div class="form-row">
            <label class="form-label" for="priezvisko">Priezvisko</label>
            <InputText id="priezvisko" v-model="form.priezvisko" placeholder="Zadajte priezvisko" class="form-field" />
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
import ThemeToggle from './ThemeToggle.vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'

export default {
  name: 'ZamestnanciEdit',
  props: ['compData'],
  components: { ThemeToggle, Button, InputText },
  data() {
    return {
      form: {
        meno: '',
        priezvisko: ''
      }
    }
  },
  async mounted() {
    await this.loadZamestnanec()
  },
  methods: {
    async loadZamestnanec() {
      try {
        const zam = await invoke('get_zamestnanec', { id: this.compData })
        this.form.meno = zam.Meno
        this.form.priezvisko = zam.Priezvisko
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri načítaní: ' + error, life: 4000 })
      }
    },
    async submit() {
      if (!this.form.meno.trim() || !this.form.priezvisko.trim()) {
        this.$toast.add({ severity: 'warn', summary: 'Upozornenie', detail: 'Vyplňte všetky polia', life: 3000 })
        return
      }

      try {
        await invoke('edit_zamestnanec', {
          id: this.compData,
          meno: this.form.meno,
          priezvisko: this.form.priezvisko
        })
        this.$toast.add({ severity: 'success', summary: 'OK', detail: 'Zmeny boli uložené', life: 2500 })
        this.back()
      } catch (error) {
        this.$toast.add({ severity: 'error', summary: 'Chyba', detail: 'Chyba pri ukladaní: ' + error, life: 4000 })
      }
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

.form-container {
  max-width: 500px;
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
