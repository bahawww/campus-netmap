// Aturan isian akun. Sama dengan atribut HTML (required/minLength/maxLength/pattern) yang tidak dipasang langsung oleh TextInput.
export const PW_MIN = 8
const USERNAME_RE = /^[A-Za-z0-9._-]{2,32}$/

export type UserErrs = { name?: string; username?: string; pass?: string }
export type PwErrs = { old?: string; pass?: string; confirm?: string }

/** Sandi baru: wajib dan minimal 8 karakter. */
export function newPassError(v: string): string | undefined {
  if (!v) return 'Kata sandi wajib diisi.'
  if (v.length < PW_MIN) return `Minimal ${PW_MIN} karakter.`
  return undefined
}

/** Tambah pengguna: nama wajib dan maks 60, username 2–32 huruf/angka/._-, sandi awal minimal 8. */
export function userErrors(v: { name: string; username: string; pass: string }): UserErrs {
  const e: UserErrs = {}
  if (!v.name) e.name = 'Nama tampil wajib diisi.'
  else if (v.name.length > 60) e.name = 'Maksimal 60 karakter.'
  if (!USERNAME_RE.test(v.username)) e.username = 'Huruf, angka, titik, garis bawah, atau minus. 2 sampai 32 karakter.'
  const pe = newPassError(v.pass)
  if (pe) e.pass = pe
  return e
}

/** Ganti sandi: sandi lama wajib, sandi baru minimal 8, ulangan wajib minimal 8 dan harus sama. */
export function pwErrors(v: { old: string; pass: string; confirm: string }): PwErrs {
  const e: PwErrs = {}
  if (!v.old) e.old = 'Kata sandi sekarang wajib diisi.'
  const pe = newPassError(v.pass)
  if (pe) e.pass = v.pass ? pe : 'Kata sandi baru wajib diisi.'
  if (!v.confirm) e.confirm = 'Ulangi kata sandi baru.'
  else if (v.confirm.length < PW_MIN) e.confirm = `Minimal ${PW_MIN} karakter.`
  else if (v.confirm !== v.pass) e.confirm = 'Kata sandi baru dan ulangannya tidak sama.'
  return e
}

/** Field pertama yang salah, dalam urutan tampilan. */
export function firstInvalid<T extends Record<string, string | undefined>>(e: T, order: (keyof T & string)[]): string | undefined {
  return order.find((k) => e[k])
}
