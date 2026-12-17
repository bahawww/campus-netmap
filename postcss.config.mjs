import babelConfig from './babel.config.js'

// StyleX (UI sekarang) dan Tailwind (app/globals.css, Fase 2) berdampingan; globals.css belum diimpor.
// babelrc/configFile false: tanpa itu StyleX terkompilasi dua kali (babel.config.js juga dibaca Next) dan gagal.
export default {
  plugins: {
    '@stylexjs/postcss-plugin': {
      include: ['src/**/*.{js,jsx,ts,tsx}', 'app/**/*.{js,jsx,ts,tsx}'],
      babelConfig: { babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] }, plugins: babelConfig.plugins },
      useCSSLayers: { prefix: 'stylex' },
    },
    '@tailwindcss/postcss': {},
  },
}
