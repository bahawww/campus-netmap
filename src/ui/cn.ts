// Penggabung kelas minimal. Tanpa tailwind-merge: primitif menyusun kelasnya sendiri tanpa tabrakan.
export const cn = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ')
