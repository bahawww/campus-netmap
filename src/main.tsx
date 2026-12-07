import './layers.css' // pertama: urutan cascade layer (reset < base < astryx < utilities)
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans' // font utama, di-host sendiri: server berjalan tanpa internet (desain Figma Formwork)
import '@fontsource-variable/geist-mono'
import './theme' // memasang kelas .dark sebelum render
import './index.css'
import App from './App.tsx'

// Geist Mono baru diunduh saat teks mono pertama dirender; muat sejak awal supaya swap font tidak menggeser baris daftar (CLS)
document.fonts?.load('1em "Geist Mono Variable"').catch(() => undefined)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
