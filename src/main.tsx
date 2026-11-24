import './maplibreWorker'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter' // Inter di-host sendiri: server berjalan tanpa internet
import '@fontsource-variable/plus-jakarta-sans' // font dashboard monitoring (desain Figma Formwork)
import '@fontsource-variable/geist-mono'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
