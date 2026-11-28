export const cx = (...a: (string | false | null | undefined | 0)[]) => a.filter(Boolean).join(' ')
