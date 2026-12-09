// Alat dan sakelar editor sebagai entri registry (id `tool:<id>`): dok, petunjuk bilah status, bantuan, palette, dan pintasan
// bersumber dari sini. Alat/sakelar yang sudah punya aksi registry (Q tahan alat, L kunci, F zoom, S belah) tinggal diberi keys di modulnya.
import type { EditorAction, Surface } from './editorActions'
import { useEditor, type Tool } from './editorStore'
import { Cable, CircleHelp, CornerDownRight, Crosshair, DoorOpen, Footprints, Frame, Hexagon, Magnet, Map, MapPin, MousePointer2, Router, Ruler, Scissors, Server, Square, SquareDashed, Waypoints, Wifi, type Icon } from './icons'
import { togglePlanHidden } from './planActions'
import type { DeviceType } from './types'

const ed = () => useEditor.getState()
const live = () => ed().editing
// Huruf pintasan lama jalan dengan atau tanpa Shift (Caps Lock, kebiasaan); angka dan simbol tidak
const kk = (k: string) => [k, `Shift+${k}`]
const DOCK: Surface[] = ['dock', 'status', 'palette']

const tool = (id: Tool, label: string, shortcut: string, icon: Icon, hint: string, when: EditorAction['when'], keys = kk(shortcut.toLowerCase())): EditorAction => ({
  id: `tool:${id}`, label, group: 'Alat', shortcut, keys, icon, hint, when, surfaces: DOCK, keywords: 'alat tool',
  enabled: live, run: () => ed().setTool(id),
})
const toggle = (id: string, label: string, shortcut: string | undefined, keys: string[] | undefined, icon: Icon, run: () => void, extra: Partial<EditorAction> = {}): EditorAction => ({
  id: `tool:${id}`, label, group: 'Tampilan', shortcut, keys, icon, when: 'both', surfaces: ['status', 'palette'], enabled: live, run, ...extra,
})
const DEVICES: [DeviceType, string, string, Icon][] = [['router', 'Router', '1', Router], ['switch', 'Switch', '2', Waypoints], ['ap', 'Access point', '3', Wifi], ['server', 'Server', '4', Server]]

export const toolActions: EditorAction[] = [
  tool('select', 'Pilih', 'V', MousePointer2, 'Klik objek untuk memilih · Shift+klik tambah · Shift+seret = kotak pilih · ? = pintasan', 'both'),
  tool('ruler', 'Ukur', 'M', Ruler, 'Klik titik pertama untuk mengukur', 'both'),
  tool('pin', 'Pin isu', 'I', MapPin, 'Klik peta untuk menaruh pin isu · Esc selesai', 'both'),
  tool('rect', 'Ruangan kotak', 'B', Square, 'Klik sudut pertama ruangan · snap ke titik sudut/tengah/garis sejajar', 'rooms'),
  tool('brect', 'Gedung kotak', 'B', Square, 'Klik sudut pertama denah gedung · snap ke titik sudut/tengah/garis sejajar', 'building'),
  tool('poly', 'Ruangan poligon', 'P', Hexagon, 'Klik titik pertama poligon', 'rooms'),
  tool('bpoly', 'Gedung poligon', 'P', Hexagon, 'Klik titik pertama poligon', 'building'),
  {
    ...tool('stair', 'Tangga', 'T', Footprints, 'Klik sudut pertama (ujung bawah tangga) · bentuk, lantai tujuan, landai dipilih di toolbar · T lagi = ganti bentuk', 'rooms'),
    // T lagi = ganti bentuk
    run: () => { const s = ed(); if (s.tool === 'stair') s.setStairKind(s.stairKind === 'straight' ? 'landing' : s.stairKind === 'landing' ? 'u' : 'straight'); else s.setTool('stair') },
  },
  tool('void', 'Void (bukaan)', 'O', SquareDashed, 'Klik sudut pertama void (ruang kosong tanpa lantai)', 'rooms'),
  tool('door', 'Pintu', 'D', DoorOpen, 'Klik di sisi ruangan untuk menaruh pintu (lebar diatur di panel Gambar) · seret tanda untuk menggeser · Esc selesai', 'rooms'),
  {
    ...tool('split', 'Belah ruangan', 'S', Scissors, 'Klik titik awal garis belah · ruangan terpilih saja yang dibelah, tanpa pilihan = semua ruangan yang ditembus', 'rooms'),
    keywords: 'alat tool bagi potong pisau split cut',
    run: () => { const ids = ed().selectedIds; ed().setTool('split'); ed().select(ids) }, // pilihan dibawa: hanya ruangan itu yang dibelah
  },
  tool('link', 'Kabel', 'K', Cable, 'Klik perangkat asal kabel', 'rooms'),
  ...DEVICES.map(([type, label, n, icon]): EditorAction => ({
    ...tool('device', label, n, icon, `Klik untuk menaruh ${type} · Esc selesai`, 'rooms', [n]),
    id: `tool:device-${type}`, run: () => ed().setTool('device', type),
  })),
  toggle('snap', 'Snap', 'F3', kk('F3'), Crosshair, () => ed().toggleSnap(), { keywords: 'snap magnet titik tahan Alt mati sementara' }),
  toggle('ortho', 'Ortho 45°', 'F8', kk('F8'), CornerDownRight, () => ed().toggleOrtho(), { keywords: 'ortho sudut 45' }),
  toggle('magnet', 'Magnet tembok', undefined, undefined, Magnet, () => ed().toggleWallMagnet(), { keywords: 'magnet tembok perangkat belokan kabel' }),
  toggle('focus', 'Mode fokus', 'X', kk('x'), Frame, () => ed().toggleFocus(), { hint: 'Kanvas grid + penggaris, peta disembunyikan', keywords: 'fokus grid penggaris' }),
  toggle('help', 'Bantuan & pintasan', '?', ['?'], CircleHelp, () => ed().setHelp(!ed().help), { keywords: 'bantuan help pintasan' }),
  toggle('plan', 'Tampilkan / sembunyikan denah latar', 'U', kk('u'), Map, togglePlanHidden, { surfaces: ['props', 'palette'], keywords: 'denah latar plan gambar' }),
]

// Petunjuk bilah status tanpa langkah gambar berjalan; '' bila alat tidak punya
export const toolHint = (id: string): string => toolActions.find((a) => a.id === id)?.hint ?? ''
