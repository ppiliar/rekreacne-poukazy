<template>
  <Button
    text
    rounded
    class="theme-toggle"
    @click="toggleTheme"
    :aria-label="isDark ? 'Prepnúť na svetlý režim' : 'Prepnúť na tmavý režim'"
    :title="isDark ? 'Svetlý režim' : 'Tmavý režim'"
  >
    <template #icon>
      <SunIcon v-if="isDark" class="icon" />
      <MoonIcon v-else class="icon" />
    </template>
  </Button>
</template>

<script>
import Button from 'primevue/button'
import { Moon as MoonIcon, Sun as SunIcon } from 'lucide-vue-next'

export default {
  name: 'ThemeToggle',
  components: { Button, MoonIcon, SunIcon },
  inject: ['theme', 'toggleTheme'],
  computed: {
    isDark() {
      return this.theme?.mode === 'dark'
    }
  }
}
</script>

<style scoped>
.icon {
  width: 18px;
  height: 18px;
}
</style>
