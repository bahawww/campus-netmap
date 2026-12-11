import type { SnmpClient, SnmpValue, Varbind } from './client.ts'

// Klien SNMP ke perangkat asli lewat pustaka net-snmp (v1/v2c/v3). Dimuat lambat (import dinamis):
// mode mock dan tes tidak pernah membuka soket UDP.
// Kredensial hanya dari env server dan tidak pernah dikirim ke browser.
export interface SnmpCredentials {
  version: '1' | '2c' | '3'
  community: string
  port: number
  timeoutMs: number
  retries: number
  v3?: { user: string; level: 'noAuthNoPriv' | 'authNoPriv' | 'authPriv'; authProtocol: string; authKey: string; privProtocol: string; privKey: string }
}

export function snmpCredentialsFromEnv(env: Record<string, string | undefined>): SnmpCredentials {
  const version = env.NETMAP_SNMP_VERSION === '3' ? '3' : env.NETMAP_SNMP_VERSION === '1' ? '1' : '2c'
  const authKey = env.NETMAP_SNMP_AUTH_KEY ?? '', privKey = env.NETMAP_SNMP_PRIV_KEY ?? ''
  return {
    version,
    community: env.NETMAP_SNMP_COMMUNITY || 'public',
    port: Number(env.NETMAP_SNMP_PORT) || 161,
    timeoutMs: Number(env.NETMAP_SNMP_TIMEOUT_MS) || 3000,
    retries: env.NETMAP_SNMP_RETRIES === undefined ? 1 : Math.max(0, Number(env.NETMAP_SNMP_RETRIES) || 0),
    v3: version === '3' ? {
      user: env.NETMAP_SNMP_USER ?? '',
      level: privKey ? 'authPriv' : authKey ? 'authNoPriv' : 'noAuthNoPriv',
      authProtocol: (env.NETMAP_SNMP_AUTH_PROTOCOL || 'sha').toLowerCase(),
      authKey,
      privProtocol: (env.NETMAP_SNMP_PRIV_PROTOCOL || 'aes').toLowerCase(),
      privKey,
    } : undefined,
  }
}

export async function openNetSnmp(host: string, cred: SnmpCredentials): Promise<SnmpClient> {
  const snmp = (await import('net-snmp')).default
  const opts = { port: cred.port, timeout: cred.timeoutMs, retries: cred.retries }
  let session
  if (cred.version === '3' && cred.v3) {
    const v = cred.v3
    const auth = snmp.AuthProtocols[v.authProtocol], priv = snmp.PrivProtocols[v.privProtocol]
    if (v.level !== 'noAuthNoPriv' && auth === undefined) throw new Error(`NETMAP_SNMP_AUTH_PROTOCOL tidak dikenal: ${v.authProtocol}`)
    if (v.level === 'authPriv' && priv === undefined) throw new Error(`NETMAP_SNMP_PRIV_PROTOCOL tidak dikenal: ${v.privProtocol}`)
    session = snmp.createV3Session(host, {
      name: v.user, level: snmp.SecurityLevel[v.level],
      ...(v.level !== 'noAuthNoPriv' ? { authProtocol: auth, authKey: v.authKey } : {}),
      ...(v.level === 'authPriv' ? { privProtocol: priv, privKey: v.privKey } : {}),
    }, { ...opts, version: snmp.Version3 })
  } else session = snmp.createSession(host, cred.community, { ...opts, version: cred.version === '1' ? snmp.Version1 : snmp.Version2c })
  session.on('error', () => undefined) // error soket dilaporkan lewat callback request
  const s = session
  return {
    get: (oids) => new Promise((ok, fail) => {
      s.get(oids, (err, vbs) => {
        if (err) {
          // v1: satu OID tidak ada = seluruh request gagal (noSuchName); anggap kosong supaya OID opsional tidak menjatuhkan poll
          if (/NoSuchName/i.test(err.name + err.message)) return ok(new Map())
          return fail(err)
        }
        ok(new Map(vbs.filter((vb) => !snmp.isVarbindError(vb)).map((vb) => [vb.oid, vb.value as SnmpValue])))
      })
    }),
    walk: (base) => new Promise((ok, fail) => {
      const out: Varbind[] = []
      s.subtree(base, 20, (vbs) => { for (const vb of vbs) if (!snmp.isVarbindError(vb)) out.push({ oid: vb.oid, value: vb.value as SnmpValue }) }, (err) => (err ? fail(err) : ok(out)))
    }),
    close: () => { try { s.close() } catch { /* sudah tertutup */ } },
  }
}
