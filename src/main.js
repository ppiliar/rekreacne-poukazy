import { createApp } from 'vue'
import App from './App.vue'
import 'reset-css'
import '@fontsource-variable/inter'
import './styles.css'
import PrimeVue from 'primevue/config'
import Aura from '@primevue/themes/aura'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import 'primeicons/primeicons.css'

const app = createApp(App)

app.use(PrimeVue, {
	theme: {
		preset: Aura,
		options: {
			darkModeSelector: '[data-theme="dark"]'
		}
	}
})

app.use(ToastService)
app.use(ConfirmationService)
app.mount('#app')
