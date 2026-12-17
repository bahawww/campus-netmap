// Dipakai Next (webpack + turbopack) dan @stylexjs/postcss-plugin. classNamePrefix sama dengan stylex.options.ts.
export default {
  presets: ['next/babel'],
  plugins: [
    ['@stylexjs/babel-plugin', {
      classNamePrefix: 'nm',
      dev: process.env.NODE_ENV !== 'production',
      runtimeInjection: false,
      unstable_moduleResolution: { type: 'commonJS', rootDir: process.cwd() },
    }],
  ],
}
