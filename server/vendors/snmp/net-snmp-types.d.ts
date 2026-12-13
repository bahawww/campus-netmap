// Tipe minimal untuk bagian net-snmp (npm, MIT) yang dipakai server/vendors/snmp/net-snmp.ts.
declare module 'net-snmp' {
  interface Varbind { oid: string; type: number; value: unknown }
  interface Session {
    get(oids: string[], cb: (error: Error | null, varbinds: Varbind[]) => void): void
    subtree(oid: string, maxRepetitions: number, feed: (varbinds: Varbind[]) => boolean | void, done: (error: Error | null) => void): void
    close(): void
    on(ev: 'error', fn: (e: Error) => void): void
  }
  interface SessionOptions { port?: number; retries?: number; timeout?: number; version?: number; transport?: string }
  interface V3User { name: string; level: number; authProtocol?: number; authKey?: string; privProtocol?: number; privKey?: string }
  const snmp: {
    Version1: number
    Version2c: number
    Version3: number
    SecurityLevel: Record<string, number>
    AuthProtocols: Record<string, number>
    PrivProtocols: Record<string, number>
    createSession(target: string, community: string, options?: SessionOptions): Session
    createV3Session(target: string, user: V3User, options?: SessionOptions): Session
    isVarbindError(vb: Varbind): boolean
  }
  export default snmp
}
