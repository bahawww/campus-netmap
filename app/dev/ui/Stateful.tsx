'use client'
import { useState, type ReactNode } from 'react'

/** Keadaan lokal untuk primitif terkendali di galeri. */
export function Stateful<T>({ init, children }: { init: T; children: (v: T, set: (v: T) => void) => ReactNode }) {
  const [v, set] = useState(init)
  return <>{children(v, set)}</>
}
