<template>
  <Button
    text
    rounded
    class="theme-toggle"
    @click="toggleTheme"
    :aria-label="isDark ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim'"
    v-tooltip.bottom="isDark ? 'Svetlý režim' : 'Tmavý režim'"
  >
    <template #icon>
      <SunIcon v-if="isDark" class="icon" />
      <MoonIcon v-else class="icon" />
    </template>
  </Button>
</template>

<script lang="ts">
import { computed, defineComponent, inject } from 'vue'
import Button from 'primevue/button'
import Tooltip from 'primevue/tooltip'
import { Moon as MoonIcon, Sun as SunIcon } from 'lucide-vue-next'
import type { ThemeState } from '../types/models'

export default defineComponent({
  name: 'ThemeToggle',
  components: { Button, MoonIcon, SunIcon },
  directives: { tooltip: Tooltip },
  setup() {
    const theme = inject<ThemeState>('theme', { mode: 'light' })
    const toggleTheme = inject<() => void>('toggleTheme', () => {})
    const isDark = computed(() => theme?.mode === 'dark')

    return {
      isDark,
      toggleTheme
    }
  }
})
</script>

<style scoped>
.icon {
  width: 18px;
  height: 18px;
}
</style>
