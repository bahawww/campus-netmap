// Penggabung kelas minimal. Tanpa tailwind-merge: primitif menyusun kelasnya sendiri tanpa tabrakan.
export const cn = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ')

/** Props primitif Base UI dengan className string (bukan fungsi state), supaya bisa digabung lewat cn. */
export type Cls<P> = Omit<P, 'className'> & { className?: string }
