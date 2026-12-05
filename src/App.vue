<template>
  <div class="app-container">
    <Toast />
    <ConfirmDialog />
    <component :is="currentComponent" :comp-data="componentData" @switch="handleSwitch" />
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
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
import type { ThemeState, UiState, ViewName } from './types/models'
import { applyTheme, getInitialTheme } from './utils/theme'

export default defineComponent({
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
      setTheme: this.setTheme,
      uiState: this.uiState
    }
  },
  data(): {
    theme: ThemeState
    uiState: UiState
    currentComponent: ViewName
    componentData: unknown
  } {
    return {
      theme: {
        mode: 'light'
      },
      uiState: {
        zamestnanciSearch: '',
        zamestnanciSortField: 'Priezvisko',
        zamestnanciSortOrder: 1,
        selectedRokByScope: {},
        currentEmployee: null
      },
      currentComponent: 'Zamestnanci',
      componentData: null
    }
  },
  mounted() {
    this.initTheme()
  },
  methods: {
    initTheme() {
      this.setTheme(getInitialTheme())
    },
    setTheme(mode: string) {
      this.theme.mode = applyTheme(mode)
    },
    toggleTheme() {
      this.setTheme(this.theme.mode === 'dark' ? 'light' : 'dark')
    },
    handleSwitch(componentName: ViewName, data: unknown = null) {
      this.currentComponent = componentName
      this.componentData = data
    }
  }
})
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
