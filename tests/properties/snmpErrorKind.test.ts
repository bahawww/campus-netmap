import fc from 'fast-check'
import { classifySnmpError, genericSnmpAdapter } from '../../server/vendors/generic-snmp.ts'
import { FixtureSnmpClient } from '../../server/vendors/snmp/client.ts'

describe('classifySnmpError and adapter error mapping', () => {
  it('classifies auth, USM, community, and config errors as error even with timeout text', () => {
    const authErrors = [
      'Authentication failed',
      'usmStatsWrongDigests',
      'usmStatsUnknownUserNames',
      'usmStatsDecryptionErrors',
      'Bad community string',
      'Invalid community',
      'NETMAP_SNMP_USER missing',
      'Authorization timed out',
      Object.assign(new Error('bad param'), { code: 'ERR_INVALID_ARG_TYPE' }),
      Object.assign(new Error('not allowed'), { code: 'EACCES' }),
      Object.assign(new Error('invalid'), { code: 'EINVAL' }),
      'unsupported security level',
      'notInTimeWindow',
    ]
    for (const err of authErrors) {
      expect(classifySnmpError(err)).toBe('error')
    }
  })

  it('classifies network timeout, unreachable, refused, and legacy empty system group as down', () => {
    const downErrors = [
      'Request timed out',
      'timeout waiting for response',
      'SNMP: grup system kosong (community/user salah atau MIB dibatasi view)',
      Object.assign(new Error('host unreachable'), { code: 'EHOSTUNREACH' }),
      Object.assign(new Error('net unreachable'), { code: 'ENETUNREACH' }),
      Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }),
      Object.assign(new Error('reset'), { code: 'ECONNRESET' }),
      Object.assign(new Error('dns'), { code: 'EAI_AGAIN' }),
    ]
    for (const err of downErrors) {
      expect(classifySnmpError(err)).toBe('down')
    }
  })

  it('property: random config/auth tokens always win over timeout tokens', () => {
    const configTok = fc.constantFrom(
      'authentication', 'authorization', 'usmStatsWrongDigests', 'wrong community',
      'NETMAP_SNMP_PASS', 'ERR_INVALID_STATE', 'decryption failed', 'unauthorized',
    )
    const netTok = fc.constantFrom('timeout', 'timed out', 'EHOSTUNREACH', 'ECONNREFUSED', '')
    fc.assert(fc.property(configTok, netTok, (c, n) => {
      expect(classifySnmpError(`${c} ${n}`)).toBe('error')
    }), { numRuns: 100 })
  })

  it('property: unrecognized benign messages never falsely classify as down', () => {
    const benign = fc.string({ minLength: 1, maxLength: 40 }).filter(
      (s) => !/timed?\s*out|timeout|ehostunreach|enetunreach|econnrefused|econnreset|enetdown|ehostdown|etimedout|enotfound|eai_again|unreachable|grup system kosong/i.test(s),
    )
    fc.assert(fc.property(benign, (s) => {
      expect(classifySnmpError(new Error(s))).toBe('error')
    }), { numRuns: 100 })
  })

  it('genericSnmpAdapter returns error for auth failures and down for timeouts', async () => {
    const a = genericSnmpAdapter({
      mode: 'live',
      open: async (t) => {
        if (t.id === 'auth') throw new Error('usmStatsWrongDigests')
        return new FixtureSnmpClient({}, 'Request timed out')
      },
    })
    const res = await a.poll([
      { id: 'auth', name: 'AuthFail', ip: '10.0.0.1' },
      { id: 'dead', name: 'Dead', ip: '10.0.0.2' },
    ], 1000)
    expect(res.get('auth')?.kind).toBe('error')
    expect(res.get('dead')?.kind).toBe('down')
  })
})
