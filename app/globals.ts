import '../src/layers.css' // pertama: urutan cascade layer
import '@fontsource-variable/inter'
import '@fontsource-variable/geist-mono'
import '../src/index.css'
import './stylex.css'
import './globals.css' // terakhir: utilitas Tailwind (layer utilities) menang atas kelas nm-* di tokens.css pada layer yang sama
