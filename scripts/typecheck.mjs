// Menjalankan keempat konfigurasi TypeScript secara paralel agar typecheck memanfaatkan semua core CPU.
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const configs = [
  'tsconfig.app.json',
  'tsconfig.node.json',
  'tsconfig.e2e.json',
  'tsconfig.next.json',
]

const tscBin = resolve('node_modules/typescript/bin/tsc')

const results = await Promise.all(
  configs.map(
    (config) =>
      new Promise((resolveResult) => {
        const child = spawn(
          process.execPath,
          [tscBin, '-p', config, '--noEmit', '--incremental', 'false'],
          { stdio: ['ignore', 'pipe', 'pipe'] },
        )
        let output = ''
        child.stdout.on('data', (chunk) => {
          output += chunk
        })
        child.stderr.on('data', (chunk) => {
          output += chunk
        })
        child.on('close', (code) => {
          resolveResult({ config, code: code ?? 1, output })
        })
      }),
  ),
)

let failed = false
for (const { config, code, output } of results) {
  if (code !== 0) {
    failed = true
    process.stderr.write(`\n--- typecheck failed: ${config} ---\n${output}\n`)
  } else if (output.trim()) {
    process.stdout.write(output)
  }
}

process.exit(failed ? 1 : 0)
