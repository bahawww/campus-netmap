// Gabung kelas bernilai truthy; penjaga false/null/undefined dibuang. Di modul sendiri supaya primitif ui/ tidak membentuk siklus dengan ui.ts
export const cx = (...a: (string | false | null | undefined | 0)[]) => a.filter(Boolean).join(' ')
