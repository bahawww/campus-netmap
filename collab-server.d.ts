// y-websocket tidak menyertakan tipe untuk util servernya
declare module 'y-websocket/bin/utils' {
  import type { Doc } from 'yjs'
  import type { IncomingMessage } from 'node:http'
  export function getYDoc(name: string, gc?: boolean): Doc
  export function getPersistence(): unknown
  export function setupWSConnection(conn: unknown, req: IncomingMessage, opts?: { docName?: string; gc?: boolean }): void
}
