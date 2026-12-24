# Kit primitif editor (src/components/editor/kit, impor dari '…/editor/kit')

| Komponen | Props |
|---|---|
| ToolButton | icon: Icon, label, kbd?, active?, hasVariants?, disabled?, onClick?. Tooltip = label + Kbd. aria-pressed. |
| Dock | label (nama toolbar), children, className?. Roving tabindex antar ToolButton, ←/→ melingkar, Home/End. |
| ToolGroup | children, label?. Garis 1 px di kiri antar grup. |
| OptionSegment | label, value, onChange(v), options: {value,label,icon?,kbd?}[], size?: 'sm'|'md'. Hug, tidak memotong. |
| StatusToggle | label, on, onChange(on), detail? (mis. "0,5 m"), title?. Titik aksen bila aktif, cincin bila mati. |
| PropRow | label, children, htmlFor?, className?. Label 84 px + slot kontrol. |
| PropSection | title, children, action?, collapsible?, open?. Lipat = Astryx Collapsible. |
| NumScrub | label (pendek, bisa diseret), ariaLabel?, value, onCommit(v), onPreview?(v), step=1, min?, max?, digits=0, unit?, disabled?. Seret: 1px=step, Shift×10, Alt×0,1; lepas = 1 onCommit. Enter/blur commit, Esc batal, ↑/↓ step. Koma Indonesia. |
| ActionRow | icon?, label, kbd? (format Kbd Astryx: "ctrl+j", "delete"), danger?, disabled?, role?: 'menuitem', onClick. |
| Swatches | label, colors: readonly string[], value?, onChange(hex). Kotak terakhir = kustom. |
| SwitchRow | label, value, onChange(v), disabled?, kbd?. |
| ChipButton | icon?, label, disabled?, onClick. |
| TreeRow | level (mulai 1), icon?, label, meta?, selected?, expanded? (undefined = daun), dim?, actions? (tampil saat hover/fokus), onSelect(e), onToggle?. Wadah role="tree" + navigasi ↑/↓ dibuat pemakai. |

Registry: src/editorActions.ts (EditorAction: id,label,group,icon?,hint?,keys?,shortcut?,surfaces?,when?,enabled,run) + src/editorTools.ts (alat `tool:*`, surfaces dock/status/options/props). Ambil alat dok = editorActions().filter(a => a.surfaces?.includes('dock') && cocok mode). Jangan tulis daftar alat/pintasan dengan tangan.
Status: kit belum pernah dilihat di browser. Pemakai pertama wajib cek visual dan perbaiki kit bila salah (boleh edit file kit, catat di laporan).
