// dihapus di Fase 4, pengganti: tidak ada, pin kelas hash Astryx hilang bersama Astryx
// src/styles/astryx-pins.css memasang ulang 153 aturan atomik Astryx di @layer components, menggantikan tabrakan kelas
// lama yang menopang tampilan live (border kartu, padding toast/sel tabel, scroll tabel). Pin ini menyebut nama kelas hash
// Astryx: bila Astryx di-upgrade dan kelas/deklarasinya berubah, pin diam-diam tidak berlaku dan tampilan berubah tanpa
// error. Tes ini membuat perubahan itu gagal keras.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..')
const DIST = join(ROOT, 'node_modules/@astryxdesign/core/dist')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
const norm = (s: string) => s.replace(/\s+/g, '').replace(/;$/, '')

const pins = readFileSync(join(ROOT, 'src/styles/astryx-pins.css'), 'utf8')
const PIN = [...pins.matchAll(/^\s*\.(x[a-z0-9]+)(?:\.\1)?\s*\{([^}]*)\}/gm)].map((m) => ({ cls: m[1], decl: norm(m[2]) }))

const astryxCss = readFileSync(join(DIST, 'astryx.css'), 'utf8')
const declsOf = (cls: string) => [...astryxCss.matchAll(new RegExp(`\\.${cls}(?![\\w-])[^{]*\\{([^}]*)\\}`, 'g'))].map((m) => norm(m[1]))
const js = walk(DIST).filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8')).join('\n')

describe('pin Astryx', () => {
  it('ada 153 pin, semuanya di @layer components', () => {
    expect(PIN.length).toBe(153)
    expect(pins.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith('@layer components {')).toBe(true)
  })

  it('setiap kelas pin masih ada di CSS Astryx dengan deklarasi yang sama', () => {
    const bad = PIN.filter((p) => !declsOf(p.cls).includes(p.decl)).map((p) => `${p.cls} { ${p.decl} }`)
    expect(bad).toEqual([])
  })

  it('setiap kelas pin masih dipakai komponen Astryx', () => {
    expect(PIN.filter((p) => !js.includes(p.cls)).map((p) => p.cls)).toEqual([])
  })
})
