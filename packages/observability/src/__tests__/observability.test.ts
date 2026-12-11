import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Config, Effect, Layer, Logger } from 'effect'
import { describe, expect, it } from 'vitest'
import { health, tracing } from '../index'

const quiet = Logger.replace(Logger.defaultLogger, Logger.none)

describe('health', () => {
  const answer = async (checks: Record<string, Effect.Effect<unknown, unknown>>) => {
    const response = await Effect.runPromise(Effect.provide(health(checks, { timeout: '50 millis' }), quiet))
    return [response.status, await response.json()]
  }

  it('answers 200 when every check passes', async () => {
    expect(await answer({ db: Effect.void })).toEqual([200, { status: 'ok', checks: { db: 'ok' } }])
  })

  it('answers 503 naming the check that failed, died or timed out', async () => {
    expect(
      await answer({ db: Effect.void, mail: Effect.fail('down'), cache: Effect.die('bug'), slow: Effect.never }),
    ).toEqual([503, { status: 'error', checks: { db: 'ok', mail: 'error', cache: 'error', slow: 'error' } }])
  })
})

describe('tracing', () => {
  it('provides nothing without an endpoint', async () => {
    expect(await Effect.runPromise(Effect.provide(Effect.succeed(1), tracing({ serviceName: 'app' })))).toBe(1)
  })

  it('exports the spans to the endpoint when the Layer closes', async () => {
    const bodies: string[] = []
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => (bodies.push(body), res.end('{}')))
    })
    await new Promise<void>((resolve) => server.listen(0, resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/traces`
    try {
      const layer = tracing({ serviceName: 'conduit', url: Config.succeed(url) })
      await Effect.runPromise(Effect.provide(Effect.withSpan(Effect.void, 'GET /api/tags'), layer))
      expect(bodies.join()).toContain('GET /api/tags')
      expect(bodies.join()).toContain('conduit')
    } finally {
      server.close()
    }
  })
})
