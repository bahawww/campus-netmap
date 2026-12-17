# Manifes pembersihan: StyleX, Astryx, dan Vite

Status: inventaris lengkap untuk fase 4 (bersih-bersih) dari `/opt/campus-netmap/.scratch/next-tailwind/PLAN.md`. Dibuat oleh W4 dari dasar `origin/alpha` 208130e8, 2026-12-17.

Cara pakai:

- Setiap item `- [ ]` ditandai `- [x]` saat penghapusan atau penggantinya sudah masuk ke branch fase 4 dan lolos gerbang di bagian G.
- Nomor baris diambil dari pohon saat inventaris dibuat. Setelah edit, nomor bisa bergeser, jadi cocokkan dengan teks yang dikutip.
- Hitungan dibuat skrip dari `git ls-files` (berkas yang dilacak saja, `node_modules`, `dist`, dan `graphify-out` tidak ikut). `package-lock.json` dan `CHANGELOG.md` tidak dihitung sebagai sumber kode (lihat bagian G dan H).
- "Baris" berarti jumlah baris yang cocok pola grup itu. Satu baris bisa masuk dua grup, jadi total grup tidak dijumlahkan.

## 0. Ringkasan

| Grup | Berkas (distinct) | Baris cocok | Pola |
|---|---|---|---|
| A. StyleX | 147 | 2365 | `@stylexjs`, `stylex.`, `defineVars`, `defineConsts`, `xstyle` |
| B. Astryx | 153 | 1531 | `@astryxdesign`, `astryx` (kelas, token, CLI, berkas) |
| C. Vite | 19 | 40 | `vite`, `import.meta.env/glob/hot`, `?url`, `ViteDevServer`, `configureServer`, `previewOnly` |
| D. Tes | lihat D1 dan D2 | - | tes penjaga + tes yang memakai impor StyleX/Astryx |
| E. package.json | 1 | - | dependencies, devDependencies, scripts |
| F. Dokumen | 10 | 36 | `.md` non-migrasi, pola `vite`, `stylex`, `astryx` |
| G. Gerbang akhir | - | lihat bagian G | perintah di bagian G (nol baris setelah cleanup) |

Angka khusus (`git grep` pada berkas yang dilacak):

- `@stylexjs/*` diimpor di 139 berkas (149 baris impor).
- `stylex.create(` 138 kali; `stylex.props(` 1919 kali; `stylex.keyframes(` 7 kali; `defineVars(` 1 kali; `defineConsts(` 6 kali; `stylex.StyleXStyles` 41 kali.
- `xstyle` ada di 246 baris pada 72 berkas.
- Berkas kode yang mengimpor `@astryxdesign/*`: 102 (301 baris). Di luar kode: 36 baris di dokumen.

Catatan: rencana (PLAN.md) menyebut 126 blok `stylex.create`. Pengukuran hari ini: 138. Angka di manifes ini yang dipakai.

## A. StyleX

### A1. Berkas yang mengimpor `@stylexjs/*`

Setiap berkas: baris impor, lalu jumlah pemanggilan API di berkas itu. Tiap berkas harus berhenti memakai StyleX sebelum paket dicabut. Untuk `package.json`, angka yang tercatat adalah baris dependency, bukan impor.

- [ ] `package.json` — impor baris 26, 40; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/App.tsx` — impor baris 2; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/account/AgentTokens.tsx` — impor baris 4; create 1, props 19, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/account/Avatar.tsx` — impor baris 1; create 0, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/account/PasswordInput.tsx` — impor baris 2; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/account/SettingRow.tsx` — impor baris 2; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/ChipRow.tsx` — impor baris 3; create 1, props 3, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Collaborators.tsx` — impor baris 1; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/CommandPalette.tsx` — impor baris 4; create 1, props 7, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/ConfirmAction.tsx` — impor baris 4; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 2
- [ ] `src/components/ConnectionStatus.tsx` — impor baris 1; create 1, props 2, keyframes 1, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/DataState.tsx` — impor baris 2; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/DayGrid.tsx` — impor baris 2; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/DeviceConsole.tsx` — impor baris 8; create 1, props 29, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/DeviceDetail.tsx` — impor baris 16; create 1, props 57, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/DeviceIcon.tsx` — impor baris 1; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/DevicePanel.tsx` — impor baris 13; create 1, props 78, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/DeviceStatus.tsx` — impor baris 1; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/DiffBar.tsx` — impor baris 2; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/EditorLayer.tsx` — impor baris 7; create 0, props 7, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/EditorPanel.tsx` — impor baris 8; create 1, props 18, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/EmptyFigure.tsx` — impor baris 2; create 1, props 3, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/ErrorState.tsx` — impor baris 3; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/FacetList.tsx` — impor baris 7; create 1, props 12, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/FloorSwitcher.tsx` — impor baris 3; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/HistoryPanel.tsx` — impor baris 17; create 1, props 38, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Hud.tsx` — impor baris 7; create 1, props 24, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Insights.tsx` — impor baris 3; create 1, props 36, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Leaderboard.tsx` — impor baris 1; create 1, props 10, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/LinkLayer.tsx` — impor baris 4; create 0, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/MapView.tsx` — impor baris 55; create 1, props 44, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Marquee.tsx` — impor baris 2; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Notice.tsx` — impor baris 2; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/PageHeader.tsx` — impor baris 3; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/Panel.tsx` — impor baris 7; create 1, props 10, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/PinEditForm.tsx` — impor baris 5; create 1, props 3, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/PinsLayer.tsx` — impor baris 10; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/PinsSection.tsx` — impor baris 9; create 1, props 17, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/PlanPanel.tsx` — impor baris 2; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/PortGrid.tsx` — impor baris 9; create 1, props 20, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/RackElevation.tsx` — impor baris 7; create 1, props 30, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/RackSection.tsx` — impor baris 22; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/ReplayBar.tsx` — impor baris 7; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/ReportSchedule.tsx` — impor baris 6; create 1, props 12, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Row.tsx` — impor baris 4; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 4
- [ ] `src/components/Ruler.tsx` — impor baris 9; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Skeletons.tsx` — impor baris 2; create 1, props 17, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/SplitPane.tsx` — impor baris 7; create 1, props 22, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 2
- [ ] `src/components/StatusIcon.tsx` — impor baris 1; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/StatusSwitch.tsx` — impor baris 1; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/TabPanel.tsx` — impor baris 2; create 0, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/TelemetryControls.tsx` — impor baris 4; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/Toolbar.tsx` — impor baris 10; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/Topology.tsx` — impor baris 2; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/TopologyTree.tsx` — impor baris 15; create 1, props 75, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/TwinViewBar.tsx` — impor baris 7; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/UnderlayLayer.tsx` — impor baris 10; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/ApPlannerSection.tsx` — impor baris 6; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/ArraySection.tsx` — impor baris 5; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/AutoNumber.tsx` — impor baris 7; create 1, props 14, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/BulkDevice.tsx` — impor baris 8; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/CablingSection.tsx` — impor baris 10; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/CheckTab.tsx` — impor baris 6; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/ContextMenu.tsx` — impor baris 5; create 2, props 14, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/DataPanel.tsx` — impor baris 5; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/FloorCopySection.tsx` — impor baris 4; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/FloorShape.tsx` — impor baris 5; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/HelpPanel.tsx` — impor baris 5; create 1, props 23, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/Lapisan.tsx` — impor baris 8; create 1, props 18, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/MobileMore.tsx` — impor baris 3; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/MobileNav.tsx` — impor baris 3; create 1, props 7, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/Properti.tsx` — impor baris 1; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/SelectionBar.tsx` — impor baris 8; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/SideLengths.tsx` — impor baris 5; create 0, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/StampsSection.tsx` — impor baris 7; create 1, props 10, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/TopBar.tsx` — impor baris 17; create 1, props 33, keyframes 2, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/ActionRow.tsx` — impor baris 4; create 1, props 6, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/ChipButton.tsx` — impor baris 2; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/Dock.tsx` — impor baris 2; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/editor/kit/Fold.tsx` — impor baris 2; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/NumScrub.tsx` — impor baris 3; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/OptionSegment.tsx` — impor baris 3; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/PropRow.tsx` — impor baris 2; create 1, props 12, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/components/editor/kit/StatusToggle.tsx` — impor baris 1; create 1, props 3, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/Swatches.tsx` — impor baris 1; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/SwitchRow.tsx` — impor baris 2; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/ToolButton.tsx` — impor baris 5; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/TreeRow.tsx` — impor baris 3; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/base.ts` — impor baris 2; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/kit/marker.stylex.ts` — impor baris 1; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/lapisan/Tree.tsx` — impor baris 4; create 1, props 5, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/BuildingProps.tsx` — impor baris 1; create 1, props 11, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/FloorProps.tsx` — impor baris 2; create 1, props 13, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/Header.tsx` — impor baris 3; create 1, props 8, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/MultiProps.tsx` — impor baris 1; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/RoomProps.tsx` — impor baris 1; create 1, props 16, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/props/logic.ts` — impor baris 1; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/editor/shared.tsx` — impor baris 1; create 1, props 3, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/inspectors.tsx` — impor baris 16; create 1, props 47, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/labels3d.ts` — impor baris 10; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 2
- [ ] `src/components/mapFloat.ts` — impor baris 4; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/components/twin3dControls.tsx` — impor baris 6; create 1, props 28, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/formwork/AreaChart.tsx` — impor baris 5; create 1, props 14, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/formwork/Sparkline.tsx` — impor baris 2; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/formwork/StatStrip.tsx` — impor baris 5; create 1, props 11, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/Access.tsx` — impor baris 36; create 2, props 98, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/Account.tsx` — impor baris 3; create 1, props 39, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/AlarmSplit.tsx` — impor baris 4; create 1, props 36, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/Alarms.tsx` — impor baris 9; create 1, props 28, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/AstryxSmoke.tsx` — impor baris 4; create 1, props 4, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/DeviceDetail.tsx` — impor baris 40; create 1, props 54, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/Devices.tsx` — impor baris 17; create 1, props 29, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/DigitalTwin.tsx` — impor baris 37; create 1, props 94, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/pages/Laporan.tsx` — impor baris 18; create 2, props 67, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/pages/MapPanel.tsx` — impor baris 5; create 1, props 15, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 2
- [ ] `src/pages/Monitoring.tsx` — impor baris 54; create 1, props 40, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 6
- [ ] `src/pages/NetworkPressure.tsx` — impor baris 21; create 1, props 38, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 4
- [ ] `src/pages/Overview.tsx` — impor baris 5; create 1, props 9, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 2
- [ ] `src/pages/dashUi.tsx` — impor baris 5; create 3, props 17, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/shell/BottomNav.tsx` — impor baris 4; create 1, props 10, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/shell/CriticalAlarm.tsx` — impor baris 7; create 1, props 14, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/shell/NotificationBell.tsx` — impor baris 11; create 1, props 41, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/shell/Shell.tsx` — impor baris 12; create 2, props 82, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 1
- [ ] `src/shell/shell.stylex.ts` — impor baris 1; create 0, props 0, keyframes 0, defineVars 0, defineConsts 1, StyleXStyles 0
- [ ] `src/styles/app.stylex.ts` — impor baris 1; create 0, props 0, keyframes 0, defineVars 1, defineConsts 5, StyleXStyles 0
- [ ] `src/styles/kit.ts` — impor baris 4; create 2, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `src/styles/ui.ts` — impor baris 5; create 3, props 2, keyframes 4, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/editorKit.test.tsx` — impor baris 2; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/houseStylex.test.tsx` — impor baris 6; create 3, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/properties/s9Lapisan.prop.test.tsx` — impor baris 15, 24; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/properties/stylexMediaOrder.prop.test.ts` — impor baris 15, 17, 23, 26; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/properties/stylexPrefix.prop.test.ts` — impor baris 14, 23, 26; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/properties/stylexShorthand.prop.test.ts` — impor baris 13, 28, 31, 78; create 2, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/s8-help.test.tsx` — impor baris 2; create 0, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/stylex.test.tsx` — impor baris 2; create 1, props 1, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/stylexHouse.test.tsx` — impor baris 4; create 1, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `tests/twinStylex.test.tsx` — impor baris 4; create 1, props 2, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `vite.config.ts` — impor baris 1; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0
- [ ] `vitest.config.ts` — impor baris 1; create 0, props 0, keyframes 0, defineVars 0, defineConsts 0, StyleXStyles 0

Berkas yang hanya memakai API StyleX tanpa impor (ditangani di D1):

- [ ] `tests/pages6a.test.ts` — create 0, props 1, keyframes 0; tes, lihat D1
- [ ] `tests/properties/iconShrink.prop.test.ts` — create 0, props 1, keyframes 0; tes, lihat D1
- [ ] `tests/properties/mapFloatDeadStyles.test.ts` — create 1, props 2, keyframes 0; tes, lihat D1

### A2. Berkas gaya StyleX, konfigurasi, dan plugin

- [ ] `src/shell/shell.stylex.ts` — 18 baris; `defineConsts` L8
- [ ] `src/styles/app.stylex.ts` — 92 baris; `defineConsts` L4, 19, 36, 70, 80; `defineVars` L10. Token app (`r`, `c`, `bp`, `mq`, `motion`, `net`) dipindah ke `@theme` sebelum berkas ini dihapus
- [ ] `src/components/editor/kit/marker.stylex.ts` — 5 baris; ekspor gaya marker
- [ ] `src/styles/ui.ts` — `stylex.keyframes` L29, 30, 31, 32 (kEnter, kPop, kFade, kTick) dan semua isi berkas
- [ ] `src/styles/kit.ts` — helper gaya kit; ganti isinya ke kelas Tailwind dan hapus impor StyleX
- [ ] `src/components/ConnectionStatus.tsx` — `stylex.keyframes` L10 (kSpin)
- [ ] `src/components/editor/TopBar.tsx` — `stylex.keyframes` L243, 244 (kPulse, kSpin)
- [ ] `stylex.options.ts` — seluruh berkas (5 baris); `classNamePrefix: 'nm'` di L2, 5
- [ ] `vite.config.ts` — impor `@stylexjs/unplugin/vite` L1; impor stylexOptions L6; plugin `stylex({...})` L25. Berkas dihapus di C1
- [ ] `vitest.config.ts` — impor L1, 3; plugin `stylex({...})` L7. Hapus baris ini, pertahankan konfigurasi `test`
- [ ] `tsconfig.node.json` — L22 `include` memuat `stylex.options.ts`
- [ ] `package.json` — dependencies `@stylexjs/stylex` L26; devDependencies `@stylexjs/unplugin` L40 (lihat E)

### A3. Nama kelas, layer, dan prefiks

- [ ] `stylex.options.ts` — prefiks kelas `nm` (L2, 5) dan komentar L1-4. Berkas dihapus
- [ ] `src/layers.css` — L2 `@layer reset, theme, base, astryx-base, astryx-theme, components, stylex, utilities;` — hapus nama `astryx-base`, `astryx-theme`, `stylex`. Layer lain tetap bila masih dipakai
- [ ] `src/formwork/tokens.css` — L191 komentar "tidak terjangkau StyleX" (sisa komentar)
- [ ] `src/styles/astryx-pins.css` — L6 komentar menyebut `stylex` sebagai layer di atas Astryx. Berkas dihapus di B2
- [ ] `src/index.css` — blok `@layer base` dan `@layer astryx-theme` (L6, 10, 31, 83)
- [ ] `tests/properties/stylexPrefix.prop.test.ts` — uji bentrok prefiks `nm` vs `x` Astryx; hapus di D1
- [ ] `src/formwork/tokens.css dan komponen (bukan StyleX)` — 23 nama `nm-*` berbeda di `src/`. Bukan keluaran StyleX, jadi tidak dihapus di fase ini. Keputusan rename ada di Fase 2 (PLAN.md)

### A4. Prop `xstyle`

`xstyle` ada di 246 baris pada 72 berkas. Hitungan per berkas untuk tag komponen Astryx (lewat pemindai tag JSX; tag komponen Astryx = nama lokal dari impor `@astryxdesign/*`):

Total `xstyle` pada tag Astryx: 96 di 34 berkas.

- [ ] `src/account/AgentTokens.tsx` — 6 tag Astryx membawa `xstyle=`
- [ ] `src/components/DeviceDetail.tsx` — 4 tag Astryx membawa `xstyle=`
- [ ] `src/components/HistoryPanel.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/components/PageHeader.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/Panel.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/PlanPanel.tsx` — 5 tag Astryx membawa `xstyle=`
- [ ] `src/components/RackElevation.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/RackSection.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/ReportSchedule.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/Skeletons.tsx` — 3 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/ApPlannerSection.tsx` — 4 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/ArraySection.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/AutoNumber.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/BulkDevice.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/CablingSection.tsx` — 5 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/CheckTab.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/DataPanel.tsx` — 3 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/FloorCopySection.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/HelpPanel.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/StampsSection.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/TopBar.tsx` — 5 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/kit/OptionSegment.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/kit/SwitchRow.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/lapisan/Tree.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/props/FloorProps.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/components/editor/props/MultiProps.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Access.tsx` — 24 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Account.tsx` — 4 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Alarms.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Devices.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/pages/DigitalTwin.tsx` — 1 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Laporan.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/pages/Overview.tsx` — 2 tag Astryx membawa `xstyle=`
- [ ] `src/shell/Shell.tsx` — 3 tag Astryx membawa `xstyle=`

Berkas lain yang memakai `xstyle` (deklarasi tipe, `xstyle` ke komponen app, atau teruskan ke `stylex.props`) dicentang saat A1 selesai. Daftar lengkap per berkas (baris `xstyle`):

- [ ] `src/account/AgentTokens.tsx` — 6 baris `xstyle`
- [ ] `src/account/Avatar.tsx` — 2 baris `xstyle`
- [ ] `src/account/SettingRow.tsx` — 2 baris `xstyle`
- [ ] `src/components/CommandPalette.tsx` — 1 baris `xstyle`
- [ ] `src/components/ConfirmAction.tsx` — 4 baris `xstyle`
- [ ] `src/components/DataState.tsx` — 4 baris `xstyle`
- [ ] `src/components/DeviceDetail.tsx` — 6 baris `xstyle`
- [ ] `src/components/DeviceIcon.tsx` — 2 baris `xstyle`
- [ ] `src/components/DevicePanel.tsx` — 4 baris `xstyle`
- [ ] `src/components/DeviceStatus.tsx` — 2 baris `xstyle`
- [ ] `src/components/ErrorState.tsx` — 3 baris `xstyle`
- [ ] `src/components/HistoryPanel.tsx` — 1 baris `xstyle`
- [ ] `src/components/Insights.tsx` — 1 baris `xstyle`
- [ ] `src/components/Leaderboard.tsx` — 1 baris `xstyle`
- [ ] `src/components/MapView.tsx` — 1 baris `xstyle`
- [ ] `src/components/PageHeader.tsx` — 4 baris `xstyle`
- [ ] `src/components/Panel.tsx` — 4 baris `xstyle`
- [ ] `src/components/PlanPanel.tsx` — 5 baris `xstyle`
- [ ] `src/components/RackElevation.tsx` — 2 baris `xstyle`
- [ ] `src/components/RackSection.tsx` — 1 baris `xstyle`
- [ ] `src/components/ReportSchedule.tsx` — 1 baris `xstyle`
- [ ] `src/components/Row.tsx` — 9 baris `xstyle`
- [ ] `src/components/Skeletons.tsx` — 3 baris `xstyle`
- [ ] `src/components/SplitPane.tsx` — 3 baris `xstyle`
- [ ] `src/components/TabPanel.tsx` — 3 baris `xstyle`
- [ ] `src/components/TelemetryControls.tsx` — 3 baris `xstyle`
- [ ] `src/components/Toolbar.tsx` — 1 baris `xstyle`
- [ ] `src/components/TopologyTree.tsx` — 2 baris `xstyle`
- [ ] `src/components/editor/ApPlannerSection.tsx` — 4 baris `xstyle`
- [ ] `src/components/editor/ArraySection.tsx` — 2 baris `xstyle`
- [ ] `src/components/editor/AutoNumber.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/BulkDevice.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/CablingSection.tsx` — 5 baris `xstyle`
- [ ] `src/components/editor/CheckTab.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/DataPanel.tsx` — 4 baris `xstyle`
- [ ] `src/components/editor/FloorCopySection.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/HelpPanel.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/StampsSection.tsx` — 2 baris `xstyle`
- [ ] `src/components/editor/TopBar.tsx` — 6 baris `xstyle`
- [ ] `src/components/editor/kit/Dock.tsx` — 3 baris `xstyle`
- [ ] `src/components/editor/kit/OptionSegment.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/kit/PropRow.tsx` — 3 baris `xstyle`
- [ ] `src/components/editor/kit/SwitchRow.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/lapisan/Tree.tsx` — 2 baris `xstyle`
- [ ] `src/components/editor/props/FloorProps.tsx` — 1 baris `xstyle`
- [ ] `src/components/editor/props/MultiProps.tsx` — 1 baris `xstyle`
- [ ] `src/components/twin3dControls.tsx` — 4 baris `xstyle`
- [ ] `src/formwork/tokens.css` — 1 baris `xstyle`
- [ ] `src/pages/Access.tsx` — 27 baris `xstyle`
- [ ] `src/pages/Account.tsx` — 4 baris `xstyle`
- [ ] `src/pages/AlarmSplit.tsx` — 3 baris `xstyle`
- [ ] `src/pages/Alarms.tsx` — 7 baris `xstyle`
- [ ] `src/pages/DeviceDetail.tsx` — 5 baris `xstyle`
- [ ] `src/pages/Devices.tsx` — 2 baris `xstyle`
- [ ] `src/pages/DigitalTwin.tsx` — 2 baris `xstyle`
- [ ] `src/pages/Laporan.tsx` — 10 baris `xstyle`
- [ ] `src/pages/MapPanel.tsx` — 3 baris `xstyle`
- [ ] `src/pages/Monitoring.tsx` — 10 baris `xstyle`
- [ ] `src/pages/NetworkPressure.tsx` — 10 baris `xstyle`
- [ ] `src/pages/Overview.tsx` — 6 baris `xstyle`
- [ ] `src/pages/dashUi.tsx` — 4 baris `xstyle`
- [ ] `src/shell/Shell.tsx` — 6 baris `xstyle`
- [ ] `src/styles/astryx-pins.css` — 1 baris `xstyle`
- [ ] `tests/cascadeParity.test.ts` — 2 baris `xstyle`
- [ ] `tests/editorKit.test.tsx` — 2 baris `xstyle`
- [ ] `tests/houseStylex.test.tsx` — 6 baris `xstyle`
- [ ] `tests/noTailwind.test.ts` — 1 baris `xstyle`
- [ ] `tests/properties/mapFloatDeadStyles.test.ts` — 1 baris `xstyle`
- [ ] `tests/properties/pagesNullDisplay.prop.test.ts` — 2 baris `xstyle`
- [ ] `tests/properties/s9Lapisan.prop.test.tsx` — 1 baris `xstyle`
- [ ] `tests/stylexHouse.test.tsx` — 2 baris `xstyle`
- [ ] `tests/twinStylex.test.tsx` — 3 baris `xstyle`

## B. Astryx (`@astryxdesign/*`)

### B1. Berkas kode yang mengimpor atau menyebut `@astryxdesign/*`

Subpath adalah komponen atau modul yang disebut (`core/<Nama>` ditulis `<Nama>`; `theme-neutral/...` dan `cli/...` ditulis lengkap). Berkas di B2 dan B3 tidak diulang di sini.

- [ ] `package.json` — baris 19, 20, 38; `(root)`, `theme-neutral`, `cli`
- [ ] `src/App.tsx` — baris 9, 13, 14, 16; `EmptyState`, `theme`, `i18n`, `Layer`
- [ ] `src/account/AgentTokens.tsx` — baris 5, 6, 8, 9, 10; `Badge`, `Button`, `CheckboxInput`, `Selector`, `TextInput`
- [ ] `src/account/Avatar.tsx` — baris 3; `Avatar`
- [ ] `src/account/PasswordInput.tsx` — baris 3, 4; `Button`, `TextInput`
- [ ] `src/account/RolePicker.tsx` — baris 2; `RadioList`
- [ ] `src/components/CommandPalette.tsx` — baris 2, 3, 5, 6, 33; `CommandPalette`, `Typeahead`, `Kbd`, `StatusDot`, `EmptyState`
- [ ] `src/components/ConfirmAction.tsx` — baris 2, 3; `Button`, `IconButton`
- [ ] `src/components/ConnectionStatus.tsx` — baris 3; `Badge`
- [ ] `src/components/DeviceConsole.tsx` — baris 3, 4, 6, 7; `Badge`, `theme`, `Button`, `theme/tokens.stylex`
- [ ] `src/components/DeviceDetail.tsx` — baris 22, 23, 24, 25, 26; `Badge`, `Button`, `IconButton`, `ToggleButton`, `Selector`
- [ ] `src/components/DevicePanel.tsx` — baris 20, 21, 22, 23, 26; `Button`, `IconButton`, `EmptyState`, `List`
- [ ] `src/components/DeviceStatus.tsx` — baris 2; `StatusDot`
- [ ] `src/components/DiffBar.tsx` — baris 9; `Button`
- [ ] `src/components/EditorPanel.tsx` — baris 5; `IconButton`
- [ ] `src/components/ErrorState.tsx` — baris 1; `Button`
- [ ] `src/components/FacetList.tsx` — baris 4, 5, 6; `CheckboxInput`, `TextInput`, `theme/tokens.stylex`
- [ ] `src/components/HistoryPanel.tsx` — baris 9, 11, 12, 13, 16; `EmptyState`, `Badge`, `Button`, `ToggleButton`, `Skeleton`
- [ ] `src/components/Insights.tsx` — baris 1; `ToggleButton`
- [ ] `src/components/MapView.tsx` — baris 56, 61; `Skeleton`, `IconButton`
- [ ] `src/components/PageHeader.tsx` — baris 2; `Heading`
- [ ] `src/components/Panel.tsx` — baris 4, 5; `Card`, `StatusDot`
- [ ] `src/components/PinEditForm.tsx` — baris 4; `Button`
- [ ] `src/components/PinsLayer.tsx` — baris 15; `Button`
- [ ] `src/components/PinsSection.tsx` — baris 13, 15; `Badge`, `Button`
- [ ] `src/components/PlanPanel.tsx` — baris 5, 6; `Button`, `ToggleButton`
- [ ] `src/components/PortGrid.tsx` — baris 7, 8; `Selector`, `TextInput`
- [ ] `src/components/RackElevation.tsx` — baris 11; `SegmentedControl`
- [ ] `src/components/RackSection.tsx` — baris 26, 27, 29; `SegmentedControl`, `TextInput`, `EmptyState`
- [ ] `src/components/ReplayBar.tsx` — baris 4, 5, 6; `SegmentedControl`, `Button`, `IconButton`
- [ ] `src/components/ReportSchedule.tsx` — baris 4, 5; `Button`, `SegmentedControl`
- [ ] `src/components/Skeletons.tsx` — baris 1; `Skeleton`
- [ ] `src/components/SplitPane.tsx` — baris 2, 3, 10; `Button`, `Kbd`, `Skeleton`
- [ ] `src/components/StatusSwitch.tsx` — baris 3, 5; `StatusDot`, `SegmentedControl`
- [ ] `src/components/TelemetryControls.tsx` — baris 7; `SegmentedControl`
- [ ] `src/components/Toolbar.tsx` — baris 2; `Selector`
- [ ] `src/components/TopologyTree.tsx` — baris 8, 9, 10, 11, 12, 13, 14, 24, 38; `Button`, `IconButton`, `SegmentedControl`, `Selector`, `TextInput`, `ToggleButton`, `theme/tokens.stylex`, `EmptyState`, `StatusDot`
- [ ] `src/components/editor/ApPlannerSection.tsx` — baris 10; `Button`
- [ ] `src/components/editor/ArraySection.tsx` — baris 9; `Button`
- [ ] `src/components/editor/AutoNumber.tsx` — baris 2, 11, 12; `TextInput`, `Button`, `SegmentedControl`
- [ ] `src/components/editor/BulkDevice.tsx` — baris 5, 6, 12; `StatusDot`, `Selector`, `SegmentedControl`
- [ ] `src/components/editor/CablingSection.tsx` — baris 8, 9; `Button`, `SegmentedControl`
- [ ] `src/components/editor/CheckTab.tsx` — baris 5; `Button`
- [ ] `src/components/editor/ContextMenu.tsx` — baris 2, 3, 4; `BottomSheet`, `IconButton`, `theme/tokens.stylex`
- [ ] `src/components/editor/DataPanel.tsx` — baris 10; `Button`
- [ ] `src/components/editor/FloorCopySection.tsx` — baris 7; `Button`
- [ ] `src/components/editor/HelpPanel.tsx` — baris 4; `Button`
- [ ] `src/components/editor/Lapisan.tsx` — baris 2; `Kbd`
- [ ] `src/components/editor/StampsSection.tsx` — baris 6, 11; `TextInput`, `Button`
- [ ] `src/components/editor/TopBar.tsx` — baris 2, 3, 4, 9, 10, 11; `Button`, `IconButton`, `Selector`, `DropdownMenu`, `Popover`, `ToggleButton`
- [ ] `src/components/editor/kit/ActionRow.tsx` — baris 2; `Kbd`
- [ ] `src/components/editor/kit/OptionSegment.tsx` — baris 1; `SegmentedControl`
- [ ] `src/components/editor/kit/SwitchRow.tsx` — baris 1; `Switch`
- [ ] `src/components/editor/kit/ToolButton.tsx` — baris 2, 3; `Tooltip`, `Kbd`
- [ ] `src/components/editor/lapisan/Tree.tsx` — baris 3; `ToggleButton`
- [ ] `src/components/editor/props/BuildingProps.tsx` — baris 4, 6; `TextInput`, `Selector`
- [ ] `src/components/editor/props/FloorProps.tsx` — baris 6, 7; `Selector`, `Button`
- [ ] `src/components/editor/props/MultiProps.tsx` — baris 2; `IconButton`
- [ ] `src/components/editor/props/RoomProps.tsx` — baris 4, 5; `TextInput`, `Selector`
- [ ] `src/components/inspectors.tsx` — baris 21, 23; `Button`, `Selector`
- [ ] `src/components/twin3dControls.tsx` — baris 3; `SegmentedControl`
- [ ] `src/index.css` — baris 2, 3, 4; `reset.css`, `astryx.css`, `theme-neutral/theme.css`
- [ ] `src/pages/Access.tsx` — baris 19, 20, 21, 22, 23, 24, 25, 26, 27; `Badge`, `Button`, `EmptyState`, `FormLayout`, `SegmentedControl`, `Selector`, `TabList`, `Table`, `TextInput`
- [ ] `src/pages/Account.tsx` — baris 4, 5, 7, 8, 9, 13; `theme/tokens.stylex`, `SegmentedControl`, `Badge`, `Button`, `FormLayout`, `Skeleton`
- [ ] `src/pages/AlarmSplit.tsx` — baris 13, 15, 16, 17; `Button`, `EmptyState`, `StatusDot`, `TextInput`
- [ ] `src/pages/Alarms.tsx` — baris 21, 24, 26, 28, 29, 30, 31, 32, 33, 34, 35; `Skeleton`, `Button`, `EmptyState`, `FormLayout`, `DateTimeInput`, `Selector`, `SegmentedControl`, `StatusDot`, `TabList`, `Table`, `TextInput`
- [ ] `src/pages/AstryxSmoke.tsx` — baris 5, 6, 7, 8, 9, 10, 11, 12; `Button`, `Card`, `Dialog`, `StatusDot`, `Table`, `TextInput`, `Toast`, `VStack`
- [ ] `src/pages/DeviceDetail.tsx` — baris 17, 18, 19, 20, 21, 22, 23, 24, 25, 32; `Button`, `EmptyState`, `IconButton`, `MetadataList`, `Skeleton`, `StatusDot`, `Table`, `TabList`, `SegmentedControl`, `ProgressBar`
- [ ] `src/pages/Devices.tsx` — baris 8, 9, 10, 11, 12, 13, 14, 15, 16; `Button`, `CheckboxInput`, `EmptyState`, `IconButton`, `DropdownMenu`, `Popover`, `SegmentedControl`, `TextInput`, `theme/tokens.stylex`
- [ ] `src/pages/DigitalTwin.tsx` — baris 20, 21, 23, 24, 28; `Button`, `EmptyState`, `IconButton`, `ToggleButton`, `SegmentedControl`
- [ ] `src/pages/Laporan.tsx` — baris 7, 8, 9, 10, 11; `StatusDot`, `Button`, `EmptyState`, `SegmentedControl`, `Table`
- [ ] `src/pages/MapPanel.tsx` — baris 9, 11, 13, 16; `EmptyState`, `Skeleton`, `Button`, `StatusDot`
- [ ] `src/pages/Monitoring.tsx` — baris 37, 38, 39, 40, 41, 42, 43, 44; `Button`, `IconButton`, `StatusDot`, `EmptyState`, `SegmentedControl`, `Skeleton`, `Table`, `Text`
- [ ] `src/pages/NetworkPressure.tsx` — baris 8, 9, 10, 11, 12, 15; `Button`, `EmptyState`, `SegmentedControl`, `Skeleton`, `Text`, `ProgressBar`
- [ ] `src/pages/Overview.tsx` — baris 9, 10, 11, 13; `Button`, `EmptyState`, `Skeleton`, `StatusDot`
- [ ] `src/pages/dashUi.tsx` — baris 6; `StatusDot`
- [ ] `src/shell/CriticalAlarm.tsx` — baris 5, 6; `Button`, `Popover`
- [ ] `src/shell/NotificationBell.tsx` — baris 4, 5, 6, 7, 8, 9, 10; `BottomSheet`, `Button`, `IconButton`, `Popover`, `SegmentedControl`, `Timestamp`, `theme/tokens.stylex`
- [ ] `src/shell/Shell.tsx` — baris 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16; `AppShell`, `Badge`, `StatusDot`, `Breadcrumbs`, `Button`, `IconButton`, `Popover`, `SegmentedControl`, `theme/tokens.stylex`, `Tooltip`, `Kbd`, `SideNav`, `TopNav`
- [ ] `src/themes/netmap/netmap.css` — baris 5, 6; `cli/@0.7.17`, `@0.7.17`
- [ ] `src/themes/netmap/netmap.css.d.ts` — baris 5, 6; `cli/@0.7.17`, `@0.7.17`
- [ ] `src/themes/netmap/netmap.d.ts` — baris 5, 6, 10, 11; `cli/@0.7.17`, `@0.7.17`, `theme`, `Icon`
- [ ] `src/themes/netmap/netmap.js` — baris 5, 6, 9; `cli/@0.7.17`, `@0.7.17`, `theme-neutral/built`
- [ ] `src/themes/netmap/netmap.variants.d.ts` — baris 5, 6, 12, 18; `cli/@0.7.17`, `@0.7.17`, `Badge`, `ProgressBar`
- [ ] `src/themes/netmap/netmapTheme.doc.mjs` — baris 3; `cli/authoring`
- [ ] `src/toast.tsx` — baris 3, 4; `Button`, `Toast`
- [ ] `tests/astryxId.test.tsx` — baris 5, 6, 7; `i18n`, `TextInput`, `DateTimeInput`
- [ ] `tests/astryxPins.test.ts` — baris 10; `dist`
- [ ] `tests/pages6a.test.ts` — baris 134, 155; `Card`, `Table`
- [ ] `tests/primitives.test.ts` — baris 80, 81, 100; `Toast`, `Button`, `Skeleton`
- [ ] `tests/properties/s9Lapisan.prop.test.tsx` — baris 6, 17; `ToggleButton`, `dist/astryx.css`
- [ ] `tests/properties/stylexPrefix.prop.test.ts` — baris 17; `dist/astryx.css`
- [ ] `tests/styleVars.test.ts` — baris 16, 17, 18; `src`, `dist`, `theme-neutral`
- [ ] `tests/stylex.test.tsx` — baris 3; `theme/tokens.stylex`
- [ ] `tests/toastAstryx.test.tsx` — baris 7; `Toast`
- [ ] `themes/netmap/netmap.css` — baris 5, 6; `cli/@0.7.17`, `@0.7.17`
- [ ] `themes/netmap/netmap.css.d.ts` — baris 5, 6; `cli/@0.7.17`, `@0.7.17`
- [ ] `themes/netmap/netmap.d.ts` — baris 5, 6, 10, 11; `cli/@0.7.17`, `@0.7.17`, `theme`, `Icon`
- [ ] `themes/netmap/netmap.js` — baris 5, 6, 9; `cli/@0.7.17`, `@0.7.17`, `theme-neutral/built`
- [ ] `themes/netmap/netmap.settings.ts` — baris 5, 7, 8; `theme-neutral`, `theme`, `theme-neutral/built`
- [ ] `themes/netmap/netmap.theme.ts` — baris 4; `theme`
- [ ] `themes/netmap/netmap.variants.d.ts` — baris 5, 6, 12, 18; `cli/@0.7.17`, `@0.7.17`, `Badge`, `ProgressBar`

### B2. Direktori, berkas khusus, dan keluaran generator

- [ ] `themes/` — 14 berkas sumber tema (`themes/netmap/*`, termasuk `tokens/` dan `palette.config.json`). Hapus seluruh folder. Pemeriksaan: tidak ada berkas `src/` yang mengimpor `themes/` di root. Sumbernya hanya dipakai oleh generator Astryx.
  - [ ] `themes/netmap/netmap.css` (2380 baris)
  - [ ] `themes/netmap/netmap.css.d.ts` (9 baris)
  - [ ] `themes/netmap/netmap.d.ts` (13 baris)
  - [ ] `themes/netmap/netmap.history.json` (1 baris)
  - [ ] `themes/netmap/netmap.js` (905 baris)
  - [ ] `themes/netmap/netmap.pictures.json` (3 baris)
  - [ ] `themes/netmap/netmap.settings.json` (700 baris)
  - [ ] `themes/netmap/netmap.settings.ts` (667 baris)
  - [ ] `themes/netmap/netmap.theme.ts` (10 baris)
  - [ ] `themes/netmap/netmap.variants.d.ts` (22 baris)
  - [ ] `themes/netmap/palette.config.json` (96 baris)
  - [ ] `themes/netmap/tokens/netmap.palette-refs.ts` (26 baris)
  - [ ] `themes/netmap/tokens/netmap.palette.receipt.json` (404 baris)
  - [ ] `themes/netmap/tokens/netmap.palette.ts` (254 baris)
- [ ] `src/themes/` — 8 berkas keluaran generate `astryx theme` (jangan diedit tangan). Hapus seluruh folder. Ada juga `src/themes/netmap/netmap.css` yang dibaca tes (lihat D1: palette, auth, radius, shim).
  - [ ] `src/themes/netmap/netmap.css` (2380 baris)
  - [ ] `src/themes/netmap/netmap.css.d.ts` (9 baris)
  - [ ] `src/themes/netmap/netmap.d.ts` (13 baris)
  - [ ] `src/themes/netmap/netmap.fonts.css` (3 baris)
  - [ ] `src/themes/netmap/netmap.js` (905 baris)
  - [ ] `src/themes/netmap/netmap.variants.d.ts` (22 baris)
  - [ ] `src/themes/netmap/netmapTheme.doc.mjs` (10 baris)
  - [ ] `src/themes/netmap/netmapTheme.ts` (2 baris)
- [ ] `src/astryx-themes.ts` — 15 baris; `themes` dan `defaultThemeSlug` diimpor App.tsx. Hapus berkas
- [ ] `src/astryx-id.ts` — 118 baris; katalog pesan id-ID untuk Astryx. Isinya (label "Wajib", format tanggal) dipindah ke modul i18n kecil sebelum berkas dihapus (lihat D1, astryxId)
- [ ] `src/styles/astryx-pins.css` — 179 baris; 153 pin di `@layer components` (dicek `tests/astryxPins.test.ts`). Hapus berkas dan impornya di `src/index.css` L6
- [ ] `src/pages/AstryxSmoke.tsx` — 79 baris; halaman cek fondasi Astryx (dev saja). Hapus berkas, rute `/__astryx` di App.tsx, dan `AstryxSmoke` di App.tsx L41, 84

### B3. CSS Astryx: impor dan selektor

- [ ] `src/index.css:1` — @import "./styles/preflight.css" layer(base);
- [ ] `src/index.css:2` — @import "@astryxdesign/core/reset.css";
- [ ] `src/index.css:3` — @import "@astryxdesign/core/astryx.css";
- [ ] `src/index.css:4` — @import "@astryxdesign/theme-neutral/theme.css";
- [ ] `src/index.css:5` — @import "./formwork/tokens.css";
- [ ] `src/index.css:6` — @import "./styles/astryx-pins.css"; /* @layer components: tampilan Astryx baseline, lihat kepala file */
- [ ] `src/index.css:8` — /* Semua warna, font, dan elevasi berasal dari src/formwork/tokens.css (tema Astryx netmap: putih/hitam bersih, satu aksen biru). */
- [ ] `src/index.css:82` — /* Hairline (figur Router): warna figur dari token Astryx. Dipasang di [data-astryx-theme] (tempat <Theme> menaruh token), bukan :root. */
- [ ] `src/index.css:83` — @layer astryx-theme {
- [ ] `src/index.css:84` — [data-astryx-theme] {
- [ ] `src/index.css:101` — .astryx-layout-content:has([data-split]), .astryx-app-shell [role='main']:has([data-split]) { background-color: var(--split-bg); }
- [ ] `src/index.css:106` — .astryx-app-shell { background-color: var(--bar-bg); }
- [ ] `src/index.css:107` — .astryx-app-shell [role='main'] { background-color: var(--color-bg); }
- [ ] `src/index.css:113` — .astryx-heading:is(h1, h2) { letter-spacing: -0.02em; }

Selektor dan token di `src/formwork/tokens.css` yang menarget DOM Astryx (`.astryx-*`, `[data-astryx-theme]`). Semua baris dicentang; selektor diganti kelas Tailwind atau dihapus:

- [ ] `src/formwork/tokens.css:1` — /* Satu sumber token: tema Astryx "netmap" (themes/netmap, satu biru #2B4FD6). File ini memberi nama app ke
- [ ] `src/formwork/tokens.css:2` — variabel Astryx dan memuat kelas global nm-* yang tidak bisa ditulis dengan StyleX. Tidak ada hex di sini: warna peta/sinyal/keparahan ada …
- [ ] `src/formwork/tokens.css:6` — Nama --color-accent, -border, -error, -success, -warning, -neutral milik Astryx sendiri: tidak dideklarasikan ulang. */
- [ ] `src/formwork/tokens.css:116` — Satu garis untuk seluruh app (docs/design-rules.md §4): warna = --hairline (sama dengan border tema Astryx), tebal 1px di semua layar,
- [ ] `src/formwork/tokens.css:173` — :is(.astryx-popover, .astryx-dropdown-menu, .astryx-selector-popup, .astryx-hover-card, .astryx-dialog[aria-label="Pencarian cepat"]) {
- [ ] `src/formwork/tokens.css:181` — .astryx-dialog[aria-label="Pencarian cepat"] input:focus-visible { outline: none; }
- [ ] `src/formwork/tokens.css:203` — .nm-toggle-pill.astryx-toggle-button { border-radius: var(--radius-pill); background-color: var(--fill-secondary-btn); }
- [ ] `src/formwork/tokens.css:204` — .nm-toggle-pill.astryx-toggle-button[data-is-pressed=true] { background-color: var(--color-surface-accent); box-shadow: inset 0 0 0 1px var…
- [ ] `src/formwork/tokens.css:212` — .nm-band-tabs > .astryx-tab-list { margin-inline-start: -14px; }
- [ ] `src/formwork/tokens.css:214` — .astryx-text-input:has(> input[type=search]) { background-color: var(--fill-tertiary); }
- [ ] `src/formwork/tokens.css:215` — .astryx-text-input:has(> input[type=search]):not(:focus-within) { border-color: transparent; }
- [ ] `src/formwork/tokens.css:217` — .astryx-progress-bar-fill[data-variant=warning] { background-color: var(--color-warning); }
- [ ] `src/formwork/tokens.css:219` — .astryx-radio-list > .astryx-item { align-items: flex-start; }
- [ ] `src/formwork/tokens.css:220` — .astryx-radio-list > .astryx-item [data-astryx-press-box] { margin-top: 2px; }
- [ ] `src/formwork/tokens.css:225` — .astryx-side-nav-item { --focus-outline-offset: -2px; }
- [ ] `src/formwork/tokens.css:357` — /* M3 tab-glide: garis bawah tab Astryx diluncurkan oleh src/components/Glide.tsx (WAAPI transform pada
- [ ] `src/formwork/tokens.css:358` — .astryx-tab-indicator bawaan). Indikator digambar ulang sebagai pil aksen lembut di belakang label (bukan garis bawah). */
- [ ] `src/formwork/tokens.css:359` — .astryx-tab-list { gap: 2px; }
- [ ] `src/formwork/tokens.css:360` — .astryx-tab-list .astryx-tab { min-height: 40px; padding-inline: 14px; isolation: isolate; border-radius: 999px; font-weight: 500; }
- [ ] `src/formwork/tokens.css:361` — .astryx-tab-list .astryx-tab[aria-selected=true], .astryx-tab-list .astryx-tab[aria-current=true] { color: var(--color-accent); font-weight…
- [ ] `src/formwork/tokens.css:362` — .astryx-tab-list .astryx-tab .astryx-tab-indicator {
- [ ] `src/formwork/tokens.css:367` — /* Radius Astryx dipetakan ke token app: Card/Section = kartu 18, kontrol = 10, jempol bersegmen = 8 (10 - sisipan 2). */
- [ ] `src/formwork/tokens.css:368` — [data-astryx-theme] { --radius-container: var(--radius-card); --radius-element: var(--radius-ctl); --radius-inner: calc(var(--radius-ctl) -…
- [ ] `src/formwork/tokens.css:370` — /* Grid 4/8 pt: tema netmap (dial spacing "compact") memakai langkah 3,5 px (0.219rem), jadi padding semua komponen Astryx
- [ ] `src/formwork/tokens.css:372` — [data-astryx-theme] {
- [ ] `src/formwork/tokens.css:379` — .astryx-dialog[aria-label="Pencarian cepat"] { margin-block: 15vh auto; }
- [ ] `src/formwork/tokens.css:381` — /* Layar sentuh: semua ukuran kontrol Astryx 44 px (target sentuh WCAG 2.5.5). Dipasang di [data-astryx-theme], elemen yang sama
- [ ] `src/formwork/tokens.css:382` — tempat tema menaruh --size-element-*; tanpa layer supaya menang atas @layer astryx-theme (di :root kalah oleh pewarisan). */
- [ ] `src/formwork/tokens.css:384` — .astryx-tab-list .astryx-tab { min-height: 44px; }
- [ ] `src/formwork/tokens.css:385` — [data-astryx-theme] { --size-element-sm: 44px; --size-element-md: 44px; --size-element-lg: 48px; }
- [ ] `src/formwork/tokens.css:390` — .astryx-segmented-control { padding: 2px; --_segmented-control-padding: 2px; --_segmented-control-radius: var(--radius-ctl); }
- [ ] `src/formwork/tokens.css:391` — .astryx-segmented-control-item[data-size="sm"] { height: calc(var(--size-element-sm) - 4px); }
- [ ] `src/formwork/tokens.css:392` — .astryx-segmented-control-item[data-size="md"] { height: calc(var(--size-element-md) - 4px); }
- [ ] `src/formwork/tokens.css:393` — .astryx-segmented-control-item[data-size="lg"] { height: calc(var(--size-element-lg) - 4px); }
- [ ] `src/formwork/tokens.css:395` — .astryx-segmented-control-item[data-selected="selected"] { background-color: var(--seg-thumb); }
- [ ] `src/formwork/tokens.css:396` — /* Tabel Astryx: sel isi kolom pertama/terakhir berpadding sama dengan kepala (16 px), jadi teks sel segaris dengan kepala dan judul kartu …
- [ ] `src/formwork/tokens.css:397` — .astryx-table-cell:first-child { padding-inline-start: 1rem; }
- [ ] `src/formwork/tokens.css:398` — .astryx-table-cell:last-child { padding-inline-end: 1rem; }
- [ ] `src/formwork/tokens.css:400` — .astryx-table-header-cell:first-child:not(:has(button)) { padding-inline-start: 1rem; }
- [ ] `src/formwork/tokens.css:401` — .astryx-table-header-cell:last-child:not(:has(button)) { padding-inline-end: 1rem; }
- [ ] `src/formwork/tokens.css:403` — .astryx-command-palette-item[data-highlighted] { background-color: var(--fill-tertiary); border-radius: var(--radius-ctl); }
- [ ] `src/formwork/tokens.css:407` — /* layout fill: lebar segmen mengikuti label lalu sisa ruang dibagi rata (Astryx: basis 0 = lebar sama), jadi "Peringatan 3" tidak
- [ ] `src/formwork/tokens.css:409` — .astryx-segmented-control-item { flex-basis: auto; }
- [ ] `src/formwork/tokens.css:413` — .astryx-text-input { padding-block: 0; }
- [ ] `src/formwork/tokens.css:414` — .astryx-text-input > input { align-self: stretch; height: auto; margin-block: -1px; }
- [ ] `src/formwork/tokens.css:418` — /* Ponsel tanpa pointer kasar: tombol Astryx di panel ponsel tetap berarea sentuh 46 (sama dengan aturan coarse di bawah) */
- [ ] `src/formwork/tokens.css:420` — .nm-phone-ctl .astryx-button { position: relative; }
- [ ] `src/formwork/tokens.css:421` — .nm-phone-ctl .astryx-button::after { content: ""; position: absolute; inset: min(0px, calc((100% - 46px) / 2)) min(0px, calc((100% - 46px)…
- [ ] `src/formwork/tokens.css:423` — /* Pegangan lembar bawah Astryx: 32x4 radius 2, jarak atas 8 (spesifikasi ponsel) */
- [ ] `src/formwork/tokens.css:424` — .astryx-bottom-sheet-handle { width: 32px; height: 4px; border-radius: 2px; margin: 8px auto 0; }
- [ ] `src/formwork/tokens.css:425` — /* Layar sentuh: radio dan kotak centang memenuhi seluruh baris Astryx (.astryx-item), jadi seluruh baris jadi target, bukan kotak 24 px */
- [ ] `src/formwork/tokens.css:427` — .astryx-item div:has(> input[type="radio"], > input[type="checkbox"]) { position: static; }
- [ ] `src/formwork/tokens.css:428` — .astryx-item input[type="radio"], .astryx-item input[type="checkbox"] { inset: 1px 0; width: 100%; height: calc(100% - 2px); }
- [ ] `src/formwork/tokens.css:430` — /* Ponsel: ukuran teks Astryx terkecil (xs 10, 2xs 8, ...) naik ke minimum mutlak 11 px. Pasangan atribut menang atas tema (@scope). */
- [ ] `src/formwork/tokens.css:432` — [data-astryx-theme][data-astryx-theme] { --font-size-xs: 11px; --font-size-2xs: 11px; --font-size-3xs: 11px; --font-size-4xs: 11px; }
- [ ] `src/formwork/tokens.css:434` — /* Layar sentuh: perluas area sentuh semua kontrol Astryx ke 46 px (44 + 2 untuk pembulatan probe) lewat ::after tanpa mengubah tata letak.
- [ ] `src/formwork/tokens.css:439` — :is(.astryx-button, .astryx-tab, .astryx-segmented-control-item, .astryx-toggle-button, .astryx-checkbox, .astryx-radio, .astryx-switch, .a…
- [ ] `src/formwork/tokens.css:440` — :is(.astryx-button, .astryx-tab, .astryx-segmented-control-item, .astryx-toggle-button, .astryx-checkbox, .astryx-radio, .astryx-switch, .a…
- [ ] `src/formwork/tokens.css:445` — /* Kelas atomik Astryx font-size: 10px (badge/label kecil, dipin di astryx-pins.css) naik ke 11 */
- [ ] `src/formwork/tokens.css:451` — .astryx-toggle-button.nm-pill { min-height: 36px; padding-inline: 16px; font-size: 14px; border-radius: 999px; background: var(--fill-terti…
- [ ] `src/formwork/tokens.css:452` — .astryx-toggle-button.nm-pill[aria-pressed=true] { background: var(--nav-ind); color: var(--color-accent); }
- [ ] `src/formwork/tokens.css:454` — .nm-map-tools .astryx-toggle-button.nm-pill { min-height: 40px; border: 1px solid var(--hairline); background: var(--color-background-surfa…
- [ ] `src/formwork/tokens.css:455` — @media (hover: hover) { .nm-map-tools .astryx-toggle-button.nm-pill:not(:disabled):hover { background: var(--color-surface-2); } }
- [ ] `src/formwork/tokens.css:456` — .nm-map-tools .astryx-toggle-button.nm-pill[aria-pressed=true] { background: linear-gradient(var(--nav-ind), var(--nav-ind)) var(--color-ba…
- [ ] `src/formwork/tokens.css:457` — .nm-map-tools .astryx-button { min-height: 40px; border: 1px solid var(--hairline); background: var(--color-background-surface); }
- [ ] `src/formwork/tokens.css:458` — @media (hover: hover) { .nm-map-tools .astryx-button:not(:disabled):hover { background: var(--color-surface-2); } }

- [ ] `e2e/corner.spec.ts` — L29: selektor `.astryx-app-shell` di `getComputedStyle`. Ganti ke kelas app shell baru
- [ ] `tests/coarseSegments.test.ts` — L2, 13, 19, 20: regex memeriksa `.astryx-*` dan `[data-astryx-theme]`
- [ ] `src/layers.css` — L2: nama layer `astryx-base`, `astryx-theme`

### B4. Provider dan konteks Astryx

- [ ] `src/App.tsx:9` — import { EmptyState } from '@astryxdesign/core/EmptyState'
- [ ] `src/App.tsx:13` — import { Theme } from '@astryxdesign/core/theme'
- [ ] `src/App.tsx:14` — import { InternationalizationProvider } from '@astryxdesign/core/i18n'
- [ ] `src/App.tsx:15` — import { idID } from './astryx-id'
- [ ] `src/App.tsx:16` — import { LayerProvider } from '@astryxdesign/core/Layer'
- [ ] `src/App.tsx:18` — import { themes, defaultThemeSlug } from './astryx-themes'
- [ ] `src/App.tsx:19` — import { useTheme } from './theme'
- [ ] `src/App.tsx:52` — const mode = useTheme((s) => s.mode) // light \| dark \| system, sama dengan kelas .dark di src/theme.ts
- [ ] `src/App.tsx:95` — <div {...stylex.props(styles.wrap)}><EmptyState icon={<EmptyFigure name="Query" label="Query: halaman tidak ditemukan" page />} title="Hala…
- [ ] `src/App.tsx:103` — <Theme theme={themes[defaultThemeSlug]} mode={mode}>
- [ ] `src/App.tsx:105` — <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>
- [ ] `src/App.tsx:108` — <LayerProvider toast={{ maxVisible: MAX_VISIBLE, inset: phone ? { bottom: 64 } : undefined }}>
- [ ] `src/App.tsx:110` — </LayerProvider>
- [ ] `src/App.tsx:111` — </InternationalizationProvider>
- [ ] `src/App.tsx:112` — </Theme>
- [ ] `src/components/DeviceConsole.tsx` — L3, 4, 6, 7, 88: `<Theme theme={themes[...]} mode="dark">` dan impor
- [ ] `tests/astryxId.test.tsx` — L5, 6, 7, 13: `InternationalizationProvider` dan impor
- [ ] `src/components/Panel.tsx / Card, dll.` — Card, Heading, Text, Dialog, dan komponen lain dari Astryx diganti primitif `src/ui/` (lihat B1 untuk daftar per berkas)

### B5. CLI, generator, dan dokumen generasi

- [ ] `package.json` — devDependencies `@astryxdesign/cli` L38
- [ ] `themes/netmap/netmap.css` — 402 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.css.d.ts` — 4 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.d.ts` — 6 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.js` — 18 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.settings.ts` — 5 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.theme.ts` — 3 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/netmap.variants.d.ts` — 7 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/palette.config.json` — 1 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/tokens/netmap.palette-refs.ts` — 1 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/tokens/netmap.palette.receipt.json` — 2 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `themes/netmap/tokens/netmap.palette.ts` — 1 baris menyebut `astryx` (perintah CLI / header generate); berkas ikut dihapus di B2
- [ ] `AGENTS.md` — blok `<!-- ASTRYX:START -->` sampai `<!-- ASTRYX:END -->` L10, 40, 41; hapus seluruh blok (lihat F)
- [ ] `tests/shim.test.ts` — L22: komentar keluaran `astryx theme`

Pemeriksaan: tidak ada perintah `astryx` di `scripts/`, `e2e/`, `.github/`, atau `package.json` `scripts` (diverifikasi saat inventaris).

### B6. Tes dan skrip yang membaca paket Astryx dari `node_modules`

- [ ] `tests/astryxPins.test.ts` — baca `node_modules/@astryxdesign/...` di L10
- [ ] `tests/properties/s9Lapisan.prop.test.tsx` — baca `node_modules/@astryxdesign/...` di L17
- [ ] `tests/properties/stylexPrefix.prop.test.ts` — baca `node_modules/@astryxdesign/...` di L17
- [ ] `tests/styleVars.test.ts` — baca `node_modules/@astryxdesign/...` di L16, 17, 18

## C. Vite

### C1. Konfigurasi, entri, dan tipe

- [ ] `vite.config.ts` — 43 baris. Hapus seluruh berkas. Plugin server pindah ke handler Next (lihat C3)
- [ ] `index.html` — 18 baris; entri Vite `<script type="module" src="/src/main.tsx">` di L16. Digantikan `app/layout.tsx` (PLAN Fase 1). Skrip tema inline di L9 dipindah ke layout
- [ ] `tsconfig.app.json` — L7: `"types": ["vite/client"]`. Hapus entri
- [ ] `tsconfig.node.json` — L22: `include` memuat `vite.config.ts`. Hapus; `stylex.options.ts` juga (A2)
- [ ] `vitest.config.ts` — konfigurasi `vitest/config` tidak mengimpor `vite.config.ts` (verifikasi saat inventaris). Setelah plugin StyleX dihapus, berkas ini berdiri sendiri
- [ ] `vitest.setup.ts` — L1: komentar Astryx (`finished` animasi SegmentedControl). Ganti komentar setelah Astryx dicabut
- [ ] `vite-env.d.ts` — tidak ada berkas ini (diverifikasi). Tidak ada tindakan

### C2. `import.meta` dan impor khusus Vite di `src/`

- [ ] `src/plan.ts` — `import.meta.env.BASE_URL` L11, 70 menjadi jalur absolut `/`
- [ ] `src/dataStore.ts` — `import.meta.env.BASE_URL` L100 menjadi `/data/...`
- [ ] `src/App.tsx` — `import.meta.env.DEV` L41 menjadi `process.env.NODE_ENV` (atau dihapus bersama AstryxSmoke)
- [ ] `src/maplibreWorker.ts` — `?url` pada impor L2 (`maplibre-gl/dist/maplibre-gl-worker.mjs?url`). Ganti ke `new URL(..., import.meta.url)` atau aset `public/` (diputuskan Fase 1)
- [ ] `(tidak ada)` — `import.meta.glob`, `import.meta.hot`, `?raw`, `?inline`, `?worker` tidak dipakai (diverifikasi: nol hasil)

### C3. Kode server dan dev/preview yang bergantung pada Vite

- [ ] `server/assets.ts:12` — previewOnly: true,
- [ ] `server/collab.ts:71` — if (!req.url?.startsWith('/collab')) return // sisanya (HMR Vite) bukan urusan kita
- [ ] `server/db.ts:54` — // Satu koneksi per proses, juga saat Vite me-restart server (modul config dimuat ulang, globalThis tetap)
- [ ] `server/host.ts:4` — // Kontrak antara plugin server dan host-nya. Host = server mandiri (server/index.ts) atau server Vite saat dev/preview
- [ ] `server/host.ts:5` — // (vite.config.ts mengadaptasi). Hanya bagian ini yang boleh dipakai plugin, jadi kode server tidak bergantung pada tipe Vite
- [ ] `server/host.ts:28` — previewOnly?: boolean // hanya untuk produksi (mis. aset hasil build); tidak dipasang di Vite dev
- [ ] `server/index.ts:1` — // Server produksi mandiri (tanpa Vite): node server/index.ts
- [ ] `server/index.ts:16` — // Middleware ala connect (yang dipakai Vite): use(fn) atau use('/awalan', fn); awalan dibuang dari req.url seperti connect
- [ ] `server/plugins.ts:24` — // Dipakai oleh vite.config.ts (dev) dan server/index.ts (produksi, tanpa Vite).
- [ ] `src/router.ts:7` — // Server sudah menyajikan index.html untuk semua jalur tanpa ekstensi (server/assets.ts, vite preview).
- [ ] `tests/hygiene.test.ts:10` — it('tidak ada kode server yang mengimpor dari vite (kontrak host = server/host.ts)', () => {
- [ ] `tests/hygiene.test.ts:11` — expect(files.filter(([, s]) => /from 'vite'/.test(s)).map(([f]) => f)).toEqual([])
- [ ] `tests/noTailwind.test.ts:30` — expect(readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')).not.toMatch(/tailwind/i)

- [ ] `server/assets.ts` — 48 baris: `previewOnly: true`, middleware `/assets` yang membaca `dist/assets` dan gzip, dan `staticFiles` untuk `dist/`. Ganti dengan handler Next di lapisan terakhir (PLAN Fase 0). Halaman login server `server/auth.ts` tetap
- [ ] `server/index.ts` — `staticFiles(resolve(root, 'dist'))` L28, 58; `config.build.outDir: 'dist'` L58; `assets()` dipasang L60; `host.config` untuk Vite. Ganti: `next({ dev }).getRequestHandler()` sebagai lapisan terakhir
- [ ] `server/host.ts` — kontrak `ServerHost`: field `previewOnly` (L28); komentar yang menyebut Vite L4, 5, 28. Hapus `previewOnly`; kontrak `middlewares`/`httpServer`/`config` boleh tetap
- [ ] `server/collab.ts` — L71: komentar "sisanya (HMR Vite)". Ganti ke "HMR Next" bila upgrade HMR diteruskan (PLAN Fase 0)
- [ ] `server/db.ts` — L54: komentar "saat Vite me-restart server". Ganti ke kalimat tanpa Vite
- [ ] `server/plugins.ts` — L24: komentar "dipakai oleh vite.config.ts (dev)". Hapus rujukan

Penanda dist/ (keluaran build Vite) di luar server:

- [ ] `Dockerfile:9` — RUN npm run build
- [ ] `Dockerfile:17` — COPY --from=build /app/dist ./dist
- [ ] `.gitignore:11` — dist
- [ ] `.gitignore:12` — dist-ssr
- [ ] `.dockerignore:2` — dist
- [ ] `e2e/serve.ts:2` — // Membuat folder data sementara (NETMAP_DATA), menjalankan server produksi (node server/index.ts) dengan dist/ yang sudah dibangun,
- [ ] `e2e/serve.ts:24` — if (!existsSync(join(root, 'dist', 'index.html'))) {
- [ ] `e2e/serve.ts:25` — console.error('e2e/serve.ts: dist/ belum ada. Jalankan "npm run build" dulu.')
- [ ] `.github/workflows/ci.yml:31` — - run: npm run build
- [ ] `.github/workflows/ci.yml:59` — - run: npm run build
- [ ] `src/router.ts:7` — // Server sudah menyajikan index.html untuk semua jalur tanpa ekstensi (server/assets.ts, vite preview).

### C4. Skrip, Docker, dan CI

- [ ] `package.json:7` — "dev": "vite", — ganti atau hapus sesuai E
- [ ] `package.json:8` — "build": "tsc -b && vite build", — ganti atau hapus sesuai E
- [ ] `package.json:15` — "preview": "vite preview", — ganti atau hapus sesuai E
- [ ] `package.json:16` — "serve": "vite build && vite preview" — ganti atau hapus sesuai E
- [ ] `Dockerfile` — L9: `RUN npm run build` di stage build; ganti ke `next build`. L17: `COPY --from=build /app/dist ./dist` jadi `.next/`, `public/`, `server/`, `scripts/`, `src/`, `app/` sesuai PLAN Fase 1 (point 5)
- [ ] `.gitignore` — L11, 12: tambah `.next/` (dist boleh dihapus setelah tidak ada yang membuatnya)
- [ ] `.dockerignore` — L2: tambah `.next`
- [ ] `.github/workflows/ci.yml` — L31, 59: `npm run build` (dua tempat). Nama skrip tetap; isi jadi `next build`
- [ ] `playwright.config.ts` — webServer memanggil `node e2e/serve.ts`, tidak memanggil Vite langsung. Tidak berubah selain perilaku `e2e/serve.ts` di bawah
- [ ] `e2e/serve.ts` — L2, 24, 25: cek `dist/index.html` dan pesan "Jalankan npm run build". Ganti ke `.next/` (BUILD_ID) sesuai build Next
- [ ] `scripts/ui-gate.sh` — tidak ada rujukan Vite. L34, 36: pengecualian `^src/(themes/[^:]*|...)` dan komentar `themes/` harus dihapus setelah folder tema dicabut
- [ ] `scripts/ui-gate.mjs` — dicek: tidak ada rujukan Vite. Tidak ada tindakan kecuali ada rujukan `src/themes/` (diverifikasi saat inventaris)

## D. Tes

### D1. Tes yang hanya menjaga aturan StyleX, Astryx, Vite, atau larangan Tailwind

Kolom "Aturan survive?" menjawab apakah aturan yang dijaga tetap berlaku setelah migrasi ke Tailwind. "Ya" berarti tes dipertahankan dengan perubahan yang tertulis; "Tidak" berarti tes dihapus karena aturannya khusus StyleX/Astryx atau dibalik oleh migrasi.

- [ ] `tests/noTailwind.test.ts` — aturan: Larangan Tailwind: tanpa kelas utilitas, direktif, atau paket Tailwind; tes ini membaca `vite.config.ts` (L30). **Aturan survive?** Tidak. Aturannya dibalik oleh migrasi. Hapus dan ganti penjaga Fase 2 (`@theme` tertutup).
- [ ] `tests/helpers/twDetect.ts` — aturan: Pendeteksi kelas utilitas Tailwind, dipakai `noTailwind.test.ts`. **Aturan survive?** Ya (sebagian). Hapus deteksi "kelas Tailwind". Logika deteksi nilai arbitrer `[...]` dipakai ulang oleh tes penjaga Fase 2.
- [ ] `tests/shim.test.ts` — aturan: Pagar Fase 8: tanpa shim warna lama, tanpa dash-token, tanpa hex/rgb di luar allowlist, tanpa kelas slop (`backdrop-blur`, `rounded-2xl`, `shadow-2xl`, `transition-all`, `text-[Npx]`), blur hanya di `tokens.css`. **Aturan survive?** Ya (sebagian). Pertahankan hex, slop, `text-[Npx]`, dan blur. Hapus "kelas warna bernama Tailwind" (L47). Ganti path `src/themes/netmap/*` (L22-24).
- [ ] `tests/houseStylex.test.tsx` — aturan: Komponen rumah StyleX: kompilator membuang shorthand, `xstyle` dan `className` tetap diteruskan. **Aturan survive?** Tidak. Khusus StyleX. Kontrak `className` pindah ke tes render biasa.
- [ ] `tests/stylexHouse.test.tsx` — aturan: SettingRow dan DeviceStatus meneruskan `xstyle` dan `className`; tanpa padding-bottom `:last-child` di StyleX. **Aturan survive?** Tidak. Hapus kontrak `xstyle`. Kontrak `className` dipertahankan di tes komponen.
- [ ] `tests/stylex.test.tsx` — aturan: StyleX dikompilasi di tes: token app dan token Astryx jadi kelas atomik. **Aturan survive?** Tidak. Hapus. Impor `colorVars` dari `@astryxdesign/core/theme/tokens.stylex` (L3) ikut hilang.
- [ ] `tests/twinStylex.test.tsx` — aturan: Twin3dControls: permukaan padat `mf.float`, `className` dan `xstyle` tetap diterapkan, tanpa sisa kelas Tailwind. **Aturan survive?** Ya (sebagian). Pertahankan kontrak permukaan dan `className`. Hapus `xstyle` (L16).
- [ ] `tests/properties/stylexPrefix.prop.test.ts` — aturan: Nama kelas StyleX tidak boleh sama dengan kelas di CSS Astryx (prefiks `nm`). **Aturan survive?** Tidak. Hapus bersama `stylex.options.ts` dan Astryx.
- [ ] `tests/properties/stylexShorthand.prop.test.ts` — aturan: Kompilator StyleX membuang shorthand (`border`, `background`, dll.); tolak shorthand itu di `stylex.create`. **Aturan survive?** Tidak. Hapus. Penjaga ini khusus kompilator StyleX.
- [ ] `tests/properties/stylexMediaOrder.prop.test.ts` — aturan: StyleX menulis `@media` menjadi `not all` saat kunci min-width tidak berurutan. **Aturan survive?** Tidak. Hapus. Titik putus dijaga di `breakpoints.prop.test.ts`.
- [ ] `tests/properties/stylexContainer.prop.test.ts` — aturan: Rentang `@container` pada satu properti tidak boleh tumpang tindih. **Aturan survive?** Ya. Tulis ulang: periksa kelas `@container` Tailwind (rentang saling lepas) bila container query dipakai.
- [ ] `tests/properties/shellHarmony.prop.test.ts` — aturan: Chrome dan konten menyatu: tanpa sudut 22px, split satu permukaan (membaca isi `stylex.create`). **Aturan survive?** Ya. Aturannya tetap. Parser diganti membaca kelas Tailwind di `app/` dan `src/shell/`.
- [ ] `tests/properties/designRules.prop.test.ts` — aturan: docs/design-rules.md: ukuran dan varian kontrol eksplisit, tanpa `lg`, pesan inline lewat `Notice`; membaca tag JSX. **Aturan survive?** Ya. Aturannya tetap. Nama tag `Button`, `IconButton`, dan `Selector` diganti nama primitif di `src/ui/`.
- [ ] `tests/properties/roundedFull.prop.test.ts` — aturan: Angka radius besar hanya dari satu token (`r.pill`); regresi `rounded-full` = calc(infinity). **Aturan survive?** Ya. Aturannya tetap. Sumber token pindah ke `@theme` (`--radius-pill`) dan path tes ikut berubah.
- [ ] `tests/properties/mapFloatDeadStyles.test.ts` — aturan: Properti kelas yang juga diatur `.nm-map-float` akan mati karena urutan layer (`utilities` di atas `stylex`). **Aturan survive?** Ya. Aturan layer tetap berlaku untuk Tailwind (`@layer utilities`). Ganti pemeriksaan kunci StyleX menjadi kelas Tailwind (`hover:`).
- [ ] `tests/properties/iconShrink.prop.test.ts` — aturan: Ikon ber-`size=` di baris flex wajib `shrink-0` (lewat gaya StyleX `noShrink`). **Aturan survive?** Ya. Aturannya tetap. Pemeriksaan diganti kelas `shrink-0`.
- [ ] `tests/properties/breakpoints.prop.test.ts` — aturan: Titik putus `sm` 40rem, `md` 48rem, `lg` 64rem, `xl` 80rem, dan `max-*` tepat kebalikannya. **Aturan survive?** Ya. Aturannya tetap. Sumbernya pindah dari `app.stylex.ts` (`bp`) ke `@theme`.
- [ ] `tests/properties/s5Parity.prop.test.ts` — aturan: Nilai computed hasil port harus sama dengan Tailwind asli (`rounded-full`, `items-start`, `border-t`). **Aturan survive?** Tidak. Regresi khusus migrasi StyleX. Kasus `rounded-full` dicakup `roundedFull`; sisanya gerbang paritas visual.
- [ ] `tests/properties/s9Lapisan.prop.test.tsx` — aturan: Komponen Lapisan memakai `ToggleButton` Astryx dan membaca `astryx.css`. **Aturan survive?** Tidak. Tergantung Astryx. Tulis ulang sebagai tes perilaku Lapisan tanpa CSS Astryx.
- [ ] `tests/properties/emptyStateFigure.test.ts` — aturan: Setiap empty state memakai figur `EmptyFigure`, bukan ikon kosong. **Aturan survive?** Ya. Aturannya tetap. Impor `EmptyState` Astryx diganti primitif di `src/ui/`.
- [ ] `tests/astryxPins.test.ts` — aturan: 153 pin di `@layer components` harus ada di CSS Astryx dan dipakai komponen Astryx. **Aturan survive?** Tidak. Hapus bersama `src/styles/astryx-pins.css`.
- [ ] `tests/astryxId.test.tsx` — aturan: Katalog id-ID: label wajib memakai "Wajib"; input tanggal memakai format Indonesia. **Aturan survive?** Ya. Aturan tetap. Pindah ke modul i18n kecil tanpa `InternationalizationProvider` Astryx.
- [ ] `tests/toastAstryx.test.tsx` — aturan: Toaster di atas `useToast` Astryx: maks 4 toast, error memakai status error, aksi tidak auto-hide. **Aturan survive?** Ya. Perilaku tetap. Mock `@astryxdesign/core/Toast` (L7) dihapus; uji Toaster milik sendiri.
- [ ] `tests/primitives.test.ts` — aturan: Pagar kebersihan primitif (tanpa kelas terlarang, satu sumber token) plus assert impor Astryx (`Toast`, `Button`, `Skeleton`). **Aturan survive?** Ya (sebagian). Anti-slop tetap. Assert nama impor Astryx (L80-81, L100) dihapus.
- [ ] `tests/styleVars.test.ts` — aturan: Setiap `var(--x)` di `src/` punya definisi. Juga memindai `node_modules/@astryxdesign`. **Aturan survive?** Ya. Pertahankan pemindaian `src/`. Hapus pemindaian `node_modules/@astryxdesign` (L16-18).
- [ ] `tests/cascadeParity.test.ts` — aturan: Nilai gap, padding, dan IconButton `sm` 28/30 px yang sudah terukur; sebagian memakai `xstyle`. **Aturan survive?** Ya (sebagian). Nilai perilaku tetap. Hapus bagian `xstyle` (L31).
- [ ] `tests/radius.test.ts` — aturan: Skala radius (docs/ui-radius.md): StyleX hanya 0/1/2/999; tanpa `rounded-[...]` arbitrer; `rounded-full` tidak di button/a/input/select. Membaca `src/themes/netmap/netmap.css` (L47). **Aturan survive?** Ya (sebagian). Aturan tetap. Bagian StyleX (L51) ditulis ulang ke Tailwind. Sumber token pindah dari `src/themes/` ke `app/globals.css`.
- [ ] `tests/headings.test.ts` — aturan: Satu `h1` per halaman (digital twin, detail perangkat). **Aturan survive?** Ya. Tidak bergantung framework. Tetap.
- [ ] `tests/palette.test.ts` — aturan: Kontras teks/grafis tema netmap; `tokens.css` tanpa hex. Membaca `src/themes/netmap/netmap.css` (L88). **Aturan survive?** Ya. Aturan tetap. Repoint pembacaan ke sumber token baru.
- [ ] `tests/coarseSegments.test.ts` — aturan: Kontrol 44 px di `pointer: coarse` lewat `[data-astryx-theme]` dan `.astryx-*`. **Aturan survive?** Ya (sebagian). Aturan 44 px tetap. Selektor `[data-astryx-theme]` dan `.astryx-*` diganti selektor baru.
- [ ] `tests/hygiene.test.ts` — aturan: Server tidak mengimpor dari `vite` (L10-11). Juga: `yjs` dan `y-websocket` hanya lewat `server/y.ts`, versi `y-websocket` 2.x. **Aturan survive?** Ya (sebagian). Aturan yjs tetap. Pertahankan tes "tidak impor vite" sebagai penjaga, atau hapus bersama Vite.
- [ ] `tests/auth.test.ts` — aturan: Membaca `src/themes/netmap/netmap.css` (L149) untuk memeriksa token tema. **Aturan survive?** Ya. Repoint pembacaan ke sumber token baru.
- [ ] `tests/pages6a.test.ts` — aturan: Kontrak fungsional Ringkasan, Perangkat, Detail, MapPanel. Assert impor `@astryxdesign/core/Card` (L134) dan `Table` (L155) dan impor StyleX (`stylex.props` 1x). **Aturan survive?** Ya (sebagian). Kontrak fungsional tetap. Assert nama impor Astryx dan StyleX dihapus atau diganti primitif.
- [ ] `tests/pages6b.test.ts` — aturan: Kontrak Alarm, Pemantauan, AreaChart. Assert "Astryx TabList/SegmentedControl/Table" (L44-63). **Aturan survive?** Ya (sebagian). Kontrak tetap. Assert nama komponen Astryx diganti primitif.
- [ ] `tests/pages6c.test.ts` — aturan: Kontrak Laporan, Access, akun. Assert struktur Card dan Astryx (L81). **Aturan survive?** Ya (sebagian). Kontrak tetap. Assert Astryx dihapus.
- [ ] `tests/s8-help.test.tsx` — aturan: HelpPanel: h3/h4 memakai skala teks micro; `<kbd>` memakai kelas dari `kit.kbd` (StyleX). **Aturan survive?** Ya (sebagian). Aturan tetap. Referensi `kit.kbd` diganti kelas Tailwind.
- [ ] `tests/properties/regress-a-ui.prop.test.tsx` — aturan: Regresi UI; memakai `stylex` atau Astryx di salah satu assert (lihat D2). **Aturan survive?** Ya (sebagian). Cek assert satu per satu; ubah yang memakai nama StyleX atau Astryx.

### D2. Tes perilaku yang memakai impor atau API StyleX/Astryx (bukan D1)

Tes ini menguji perilaku, jadi tetap dipertahankan. Yang diubah hanya impor dan render komponen.

- [ ] `tests/editorKit.test.tsx` — StyleX: impor L2; create 1, props 0

Tes yang merender komponen app (tanpa impor langsung dari StyleX atau Astryx) tidak perlu diubah sendiri. Ia ikut berubah saat komponen yang dirender diganti.

Tes lain yang hanya menyebut `xstyle` (bukan impor) cukup dicek ulang setelah A4 selesai.

### D3. Pemeriksaan tambahan di `e2e/`

- [ ] `e2e/corner.spec.ts` — L29: selektor `.astryx-app-shell`. Ganti ke selektor shell baru
- [ ] `e2e/twin.spec.ts` — L46: komentar "Slot ikon EmptyState Astryx". Ganti komentar

## E. package.json

Hapus (dependencies):

- [ ] `package.json` — `@astryxdesign/core` L19
- [ ] `package.json` — `@astryxdesign/theme-neutral` L20
- [ ] `package.json` — `@stylexjs/stylex` L26

Hapus (devDependencies):

- [ ] `package.json` — `@astryxdesign/cli` L38
- [ ] `package.json` — `@stylexjs/unplugin` L40
- [ ] `package.json` — `@vitejs/plugin-react` L49
- [ ] `package.json` — `unplugin` L63
- [ ] `package.json` — `vite` L65

Pindah ke dependencies (untuk Next, dibutuhkan saat runtime):
Tambahkan `next` (versi stabil saat Fase 0) ke dependencies. Belum ada di `package.json`.


- [ ] `package.json` — `react` L58 dari devDependencies ke dependencies
- [ ] `package.json` — `react-dom` L59 dari devDependencies ke dependencies

Pertahankan (dicek, tidak ada tindakan): `@types/react`, `@types/react-dom`, `typescript`, `vitest`, `happy-dom`, `@testing-library/*`, `oxlint`, `@playwright/test`.

Skrip:

- [ ] `package.json` — `dev` L7: ganti ke `next dev`
- [ ] `package.json` — `build` L8: `tsc -b && vite build` ganti ke `next build` (tetap `tsc` jika diperlukan)
- [ ] `package.json` — `preview` L15: hapus, atau `next start`
- [ ] `package.json` — `serve` L16: `vite build && vite preview` hapus atau ganti `next build && next start`
- [ ] `package.json` — `start` L9: `node server/index.ts` tetap (server kustom)
- [ ] `package.json` — `test:visual` L13: pakai `scripts/ui-gate.sh`; tetap

Verifikasi setelah `npm uninstall` (C dan E sebagai satu langkah):

- [ ] `npm ls vite` hanya menampilkan `vitest` sebagai pemakai. Lihat H, butir 1.
- [ ] `npm ls @stylexjs/stylex @astryxdesign/core @astryxdesign/theme-neutral @astryxdesign/cli` kosong.
- [ ] `git grep -n "stylexjs\|astryxdesign\|"vite"" -- package.json package-lock.json` hanya menampilkan lock (dan lock tanpa pemakai langsung).

## F. Dokumen (`docs/*.md`, `README.md`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`)

Setiap baris yang menyebut StyleX, Astryx, atau Vite (sebagai alat, bukan kata biasa). `vitest` tidak dihitung. Dokumen yang mencatat sejarah (`docs/UPGRADE-PLAN.md`, `docs/ui-audit.md`, `docs/invariants.md`, `CHANGELOG.md`) boleh tetap dengan satu kalimat catatan bahwa itu sejarah. Dokumen yang menjelaskan keadaan sekarang harus diperbarui.

- [ ] `AGENTS.md:11` — Astryx v0.7.17 · 174 components
- [ ] `AGENTS.md:12` — CLI: run every command as 'npx astryx <cmd>' (shown below as 'astryx ...').
- [ ] `AGENTS.md:15` — import "@astryxdesign/core/reset.css";
- [ ] `AGENTS.md:16` — import "@astryxdesign/core/astryx.css";
- [ ] `AGENTS.md:19` — 1. 'astryx build "<idea>"' — names the template to scaffold from and the parts it lacks.
- [ ] `AGENTS.md:20` — 2. 'astryx template <name> <path>' — scaffold it; keep its frame, gap and padding; replace the content.
- [ ] `AGENTS.md:21` — 3. 'astryx component <Name>' to read props before using one; 'astryx template <Block>' prints a block example to read for a part it lacks. Astryx names differ from other…
- [ ] `AGENTS.md:23` — Before you deliver a build, run 'astryx doctor --built <dir>'; don't deliver it if it fails.
- [ ] `AGENTS.md:27` — - Read 'astryx docs layout' before changing a template's frame.
- [ ] `AGENTS.md:30` — - THEMES: palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app ('editor set <name> spacing tight'), never gap and padd…
- [ ] `AGENTS.md:33` — 'astryx help' lists every command. Key ones beyond the workflow:
- [ ] `AGENTS.md:36` — docs <topic>       getting-started, principles, tokens, theme … ('astryx docs' lists all)
- [ ] `AGENTS.md:40` — To remove this block, run 'astryx init --remove-agents', which removes it from the agent files at the project root and in the folder you run it in; from any other file i…
- [ ] `README.md:8` — - React + TypeScript + Vite
- [ ] `docs/UPGRADE-PLAN.md:11` — \| Runtime \| Server = plugin Vite yang dijalankan lewat 'vite preview'. Container menjalankan 'npm ci && vite build' setiap start. \| Start lambat, butuh internet saat …
- [ ] `docs/UPGRADE-PLAN.md:42` — - GitHub Actions: 'tsc -p tsconfig.app.json', 'tsc -p tsconfig.node.json', 'oxlint', 'vitest run', 'vite build'.
- [ ] `docs/UPGRADE-PLAN.md:50` — - Ubah tiap plugin menjadi fungsi 'install(app, httpServer, cfg)'. Plugin Vite tinggal pembungkus tipis supaya 'npm run dev' tetap jalan.
- [ ] `docs/UPGRADE-PLAN.md:52` — - 'Dockerfile' multi-stage: stage build ('npm ci', 'vite build'), stage run ('node:22-alpine', hanya dependency runtime, user non-root). Data di volume '/data', bukan bi…
- [ ] `docs/UPGRADE-PLAN.md:58` — Risiko: perilaku 'vite preview' yang diandalkan diam-diam (gzip, header cache). Mitigasi: bandingkan header respons lama dan baru dengan 'curl -I' untuk setiap jalur.
- [ ] `docs/UPGRADE-PLAN.md:153` — \| 1 \| Selesai \| Plugin tetap memakai antarmuka plugin Vite; 'server/index.ts' menyediakan host pengganti (lebih sedikit perubahan daripada refaktor 'install()'). Imag…
- [ ] `docs/architecture.md:9` — Produksi berjalan sebagai **satu proses Node mandiri** ('node server/index.ts', tanpa Vite) di dalam image Docker. Proses itu menyajikan front-end hasil build ('dist/') …
- [ ] `docs/architecture.md:47` — \| UI \| React 19, TypeScript, Vite \|
- [ ] `docs/architecture.md:96` — Pengembangan: 'npm run dev' (Vite + plugin yang sama, data di './.netmap-data').
- [ ] `docs/architecture.md:105` — plugins.ts       daftar plugin server, dipakai index.ts dan vite.config.ts
- [ ] `docs/architecture.md:184` — Urutan di 'server/plugins.ts': auth, collab, monitor, versions, plans, backup. Setiap plugin adalah 'ServerPlugin' ('server/host.ts'): 'install(host)' hanya memakai 'mid…
- [ ] `docs/architecture.md:187` — Satu-satunya pintu ke 'yjs' dan util server 'y-websocket' 2.x ('bin/utils'; versi 3 tidak punya, karena itu 'package.json' mengunci '^2'). Saat start server menolak jala…
- [ ] `docs/architecture.md:273` — npm run dev                         # pengembangan (Vite + plugin server)
- [ ] `docs/design-rules.md:36` — - Semua pesan inline (peringatan, galat, info, sukses) memakai 'Notice' ('src/components/Notice.tsx'). 'Banner' Astryx tidak dipakai.
- [ ] `docs/design-tokens.md:3` — Satu sumber: tema Astryx **netmap** ('themes/netmap/', hasil build di 'src/themes/netmap/', jangan diedit tangan). Satu biru: '#2B4FD6'.
- [ ] `docs/design-tokens.md:9` — \| Gaya baru \| StyleX ('stylex.create' + token '@astryxdesign/core/theme/tokens.stylex' + 'src/styles/app.stylex.ts'), dipasang lewat 'xstyle' atau 'stylex.props' \|
- [ ] `docs/design-tokens.md:15` — Urutan cascade layer: 'src/layers.css' ('stylex' di atas Astryx, di bawah utility Tailwind).
- [ ] `docs/invariants.md:568` — \| '81d712c' \| crash Origin '/collab' ('vite.config.ts') dan penjaga gedung kosong ('App.tsx', JSX) \| **tidak diuji** (server dev / JSX tanpa setup render) \|
- [ ] `docs/ui-audit.md:15` — > Note: 'localhost:5174' runs Vite dev server, so unbundled module transforms inflate JS bootup/unused JS compared to 'npm run build'. Post-redesign Lighthouse will be m…
- [ ] `docs/ui-audit.md:22` — ### Baseline Production Bundle ('npm run build' — Vite 8.3.4, 1.03s)
- [ ] `docs/ui-picks-x.md:4` — - Tema Astryx netmap jadi satu-satunya sumber token; '--fw-*' dihapus. Biru tunggal '#2B4FD6' (halaman login server ikut warna, layout tetap).
- [ ] `docs/ui-radius.md:7` — > **Arah Apple (14 Des 2026) menggantikan nilai di bawah:** '--radius-card' 18px (kartu, panel, popover; = Astryx container), '--radius-tile' 12px (KPI tile, blok isi), …

Blok khusus yang harus dihapus seluruhnya: `AGENTS.md` dari `<!-- ASTRYX:START -->` sampai `<!-- ASTRYX:END -->` (L10, 40, 41). Blok ini menyuruh agen memakai CLI `astryx`.

Dokumen yang juga harus diperbarui di fase 4 menurut PLAN.md: `docs/architecture.md`, `docs/design-rules.md`, `docs/design-tokens.md`, `docs/deploy.md`, `docs/testing.md`, `README.md`, `AGENTS.md`. `docs/design-tokens.md:3` menyebut hasil build di `src/themes/netmap/`; jalurnya ikut dihapus.

## G. Gerbang akhir: perintah yang harus mengembalikan nol baris

Perintah ini memakai `git grep`, jadi hanya berkas yang dilacak yang dipindai (`node_modules`, `dist`, dan `.next` yang tidak dilacak tidak ikut). `docs/migration/` dikecualikan karena manifes ini sendiri menyebut nama-nama itu.

```bash
git grep -nE \
  -e "@stylexjs" -e "@astryxdesign" -e "@vitejs" \
  -e "stylex\.(create|props|keyframes|defineVars|defineConsts|StyleXStyles)" \
  -e "defineVars\(|defineConsts\(|createTheme\(" \
  -e "xstyle" \
  -e "from ['\"]vite['\"]" -e "from ['\"]vite/" -e "['\"]vite/client['\"]" \
  -e "import\.meta\.(env|glob|hot)" -e "\?url['\"]" \
  -e "ViteDevServer|configureServer|configurePreviewServer|toVite|previewOnly" \
  -e "\"vite\"" \
  -e "astryx-|data-astryx|\[data-astryx-theme\]" \
  -- src app server tests scripts e2e .github public index.html Dockerfile '*.ts' '*.tsx' '*.mjs' '*.json' '*.sh' ':!package-lock.json' ':!.scratch' \
  ; echo "hits=$?"
```

Keluaran yang diharapkan: tidak ada baris, lalu `hits=1` (grep mengembalikan 1 bila tidak ada cocok). `git grep` mengembalikan 1 untuk nol hasil.

Gerbang kedua (dokumen, setelah F selesai). Kecualikan `CHANGELOG.md` dan `docs/migration/`:

```bash
git grep -nE "\bvite\b|Vite|StyleX|stylex|Astryx|astryx" -- "*.md" ":!CHANGELOG.md" ":!docs/migration" ":!.scratch" ; echo "hits=$?"
```

Catatan pengecualian: `package-lock.json` tidak dipindai karena `vitest` mensyaratkan peer `vite` (lihat H, butir 1). `CHANGELOG.md` berisi sejarah. Tidak ada pola yang memakai `vitest` sehingga `vitest` tidak pernah cocok. Pola `"vite"` (dengan tanda kutip) menangkap kunci dependency; pola `\bvite\b` di gerbang dokumen menangkap kata biasa, jadi perlu dicek manual bila ada false positive.

Baseline sebelum cleanup (dihitung dari perintah di atas): 3157 baris di 187 berkas.

## H. Temuan yang tidak biasa dan butuh keputusan owner

- [ ] **Vite tetap terpasang sebagai peer wajib vitest.** `package-lock.json`: `node_modules/vitest` punya `peerDependencies.vite` = `^6.4.0 || ^7.0.0 || ^8.0.0` tanpa `optional`. npm memasang peer wajib otomatis, jadi `vite` tetap ada di `node_modules` dan lock walau dihapus dari `package.json`. Ini dibolehkan oleh catatan tugas, tetapi pemilik harus tahu. Pilihan: terima peer ini, atau ganti runner tes (`node:test`) di fase terpisah.
- [ ] **Dua folder tema.** `themes/netmap/` (sumber, 14 berkas) dan `src/themes/netmap/` (keluaran generate, 8 berkas) keduanya ada. Manifes ini menghapus keduanya. Tes `palette`, `auth`, `radius`, dan `shim` membaca `src/themes/netmap/netmap.css` sebagai sumber token; itu harus dipindah dulu.
- [ ] **StyleX di tes.** 13 berkas tes menyentuh StyleX (impor atau `stylex.`). Tes penjaga StyleX (D1) dan tes perilaku (D2) dibedakan di manifes.
- [ ] **Vite API di server.** `server/assets.ts` (middleware `previewOnly`, `staticFiles(dist)`) dan `server/index.ts` (`config.build.outDir`) memakai konsep Vite. `server/host.ts` punya field `previewOnly` yang hanya dipakai `assets()`. Server tidak mengimpor paket `vite` (dicek oleh `tests/hygiene.test.ts`).
- [ ] **Selektor DOM Astryx di CSS dan e2e.** `src/formwork/tokens.css` (53 baris `astryx-*`) dan `e2e/corner.spec.ts:29` memakai kelas yang dibuat Astryx. Ini perlu dipetakan ulang ke kelas milik sendiri sebelum Astryx dicabut, kalau tidak tampilan berubah diam-diam.
- [ ] **Jumlah blok StyleX.** Rencana menyebut 126 blok `stylex.create`. Pengukuran hari ini 138 (lihat ringkasan). Rencana perlu diperbarui atau angka ini dijelaskan.
- [ ] **Dokumen salah jalur.** `docs/design-tokens.md:3` menyebut `src/themes/netmap/` sebagai hasil build; `themes/netmap/` adalah sumbernya. Perbaiki atau hapus saat F dikerjakan.
- [ ] **`nm-*` bukan StyleX.** Kelas `nm-*` (sekitar 125 nama) adalah CSS global buatan sendiri. Prefiks `nm` hanya ada di `classNamePrefix` StyleX. Saat `stylex.options.ts` dihapus, kelas `nm-*` tidak ikut hilang; jangan dianggap sisa StyleX.
- [ ] **`unplugin` tidak dipakai langsung.** Tidak ada `from 'unplugin'` di kode. Paket ini ikut dihapus setelah `@stylexjs/unplugin` dan `vite` pergi (lihat E).
- [ ] **`.scratch/` tercatat di git.** 90 berkas catatan rencana dan sejarah (mis. `.scratch/editor-pro/PLAN.md`). 6 berkas di dalamnya menyebut StyleX, Astryx, atau Vite. Gerbang tidak memindainya. Keputusan owner: biarkan sebagai sejarah, atau hapus dari git di fase 4 (di luar lingkup fase code).
- [ ] **Urutan wajib.** `tests/noTailwind.test.ts` dan `tests/shim.test.ts` akan gagal begitu Tailwind masuk. Keduanya harus diganti di commit yang sama dengan pemasangan Tailwind, bukan belakangan.

Fakta yang diverifikasi saat inventaris:

- Tidak ada `vite-env.d.ts` di repo. Tipe `vite/client` hanya dari `tsconfig.app.json`.
- Tidak ada `import.meta.glob`, `import.meta.hot`, `?raw`, `?inline`, atau `?worker` di kode.
- Tidak ada perintah `astryx` di `scripts/`, `e2e/`, `.github/`, atau skrip `package.json`.
- `playwright.config.ts` tidak memanggil Vite. Ia memanggil `node e2e/serve.ts` yang memerlukan `dist/index.html`.

Penolakan dan batas: manifes ini tidak mengubah kode. Hanya berkas ini yang ditulis.

