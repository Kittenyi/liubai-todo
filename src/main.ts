import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/base.css'

const app = createApp(App)

app.use(createPinia())
// 界面出错时留一条痕迹，而不是整块白屏。
app.config.errorHandler = (cause) => {
  console.error('[留白] 界面错误', cause)
}

app.mount('#app')
