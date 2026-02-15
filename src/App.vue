<template>
  <div id="app" class="app-container">
    <Toast />
    <ConfirmDialog />
    <component :is="currentComponent" :comp-data="componentData" @switch="handleSwitch" />
  </div>
</template>

<script>
import Toast from 'primevue/toast'
import ConfirmDialog from 'primevue/confirmdialog'
import Zamestnanci from './components/Zamestnanci.vue'
import Doklady from './components/Doklady.vue'
import ZamestnanciAdd from './components/ZamestnanciAdd.vue'
import ZamestnanciEdit from './components/ZamestnanciEdit.vue'
import DokladyAdd from './components/DokladyAdd.vue'
import DokladyEdit from './components/DokladyEdit.vue'
import SportDoklady from './components/SportDoklady.vue'
import SportDokladyAdd from './components/SportDokladyAdd.vue'
import SportDokladyEdit from './components/SportDokladyEdit.vue'
import Reports from './components/Reports.vue'
import { invoke } from '@tauri-apps/api/core'

export default {
  components: {
    Toast,
    ConfirmDialog,
    Zamestnanci,
    Doklady,
    ZamestnanciAdd,
    ZamestnanciEdit,
    DokladyAdd,
    DokladyEdit,
    SportDoklady,
    SportDokladyAdd,
    SportDokladyEdit,
    Reports
  },
  provide() {
    return {
      theme: this.theme,
      toggleTheme: this.toggleTheme,
      setTheme: this.setTheme
    }
  },
  data() {
    return {
      theme: {
        mode: 'light'
      },
      currentComponent: 'Zamestnanci',
      componentData: null
    }
  },
  async mounted() {
    this.initTheme()

    // Initialize database when app loads
    try {
      await invoke('init_db')
    } catch (error) {
      this.$toast.add({
        severity: 'error',
        summary: 'Chyba',
        detail: 'Failed to initialize database: ' + error,
        life: 4000
      })
    }
  },
  methods: {
    initTheme() {
      try {
        const stored = localStorage.getItem('theme.mode')

        if (stored === 'dark' || stored === 'light') {
          this.setTheme(stored)
          return
        }

        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        this.setTheme(prefersDark ? 'dark' : 'light')
      } catch {
        this.setTheme('light')
      }
    },
    setTheme(mode) {
      this.theme.mode = mode === 'dark' ? 'dark' : 'light'

      if (this.theme.mode === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark')
      } else {
        document.documentElement.removeAttribute('data-theme')
      }

      try {
        localStorage.setItem('theme.mode', this.theme.mode)
      } catch {
        // ignore
      }
    },
    toggleTheme() {
      this.setTheme(this.theme.mode === 'dark' ? 'light' : 'dark')
    },
    handleSwitch(componentName, data) {
      this.currentComponent = componentName
      this.componentData = data
    }
  }
}
</script>

<style scoped>
.app-container {
  width: 100%;
  height: 100vh;
  overflow: hidden;
}

@media print {
  .app-container {
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    display: block !important;
  }
}
</style>
