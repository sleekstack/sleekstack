import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { Effect, Layer } from 'effect'
import { describe, expect, it } from 'vitest'
import { appRuntime, runProcess } from '../index'

/** A Node process that runs `source` as an entry: a Layer it can name `opened`, and `say` to print a line. */
const entry = (source: string, env: Record<string, string> = {}) => {
  const prelude = `
    import { Config, Data, Effect, Layer, Schema } from 'effect'
    import { appRuntime, onStop } from './src/runtime.ts'
    import { runProcess } from './src/process.ts'
    const say = (line) => Effect.sync(() => console.log(line))
    const opened = Layer.effectDiscard(Effect.acquireRelease(say('opened'), () => say('closed')))
    const main = async (options) => process.exit(await runProcess(options))\n`
  // On thence, `process.execPath` runs plain code only with `BUN_BE_BUN`.
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', prelude + source],
    { cwd: join(import.meta.dirname, '../..'), env: { PATH: process.env.PATH, BUN_BE_BUN: '1', ...env } },
  )
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (output += chunk))
  const closed = once(child, 'close')
  return {
    kill: (signal: NodeJS.Signals) => child.kill(signal),
    prints: (line: string) => expect.poll(() => output, { timeout: 10_000, interval: 10 }).toContain(line),
    /** Its exit code, or the signal that killed it, and the lines it printed. */
    ended: async () => {
      const [code, signal] = await closed
      return { code: code ?? signal, lines: output.trim().split('\n') }
    },
  }
}

describe.concurrent('a service', { timeout: 20_000 }, () => {
  it.each(['SIGTERM', 'SIGINT'] as const)('finishes its running work on %s, closes and exits 0', async (signal) => {
    const app = entry(`
      const runtime = appRuntime({ layer: opened })
      await main({ runtime, serve: async () => {
        void runtime.run(Effect.andThen(Effect.sleep(300), say('answered')))
        console.log('ready')
      } })`)
    await app.prints('ready')
    app.kill(signal)
    expect(await app.ended()).toEqual({ code: 0, lines: ['opened', 'ready', 'answered', 'closed'] })
  })

  it('stays up with nothing to do, and runs what serve returned while its Layers are open', async () => {
    const app = entry(`
      const runtime = appRuntime({ layer: opened })
      await main({ runtime, serve: async () => {
        console.log('ready')
        // The last request arrives after the listener closed, when no call was running.
        return Effect.andThen(Effect.sleep(100), Effect.sync(() => {
          void runtime.run(Effect.andThen(Effect.sleep(100), say('last answer')))
        }))
      } })`)
    await app.prints('ready')
    await new Promise((resolve) => setTimeout(resolve, 200))
    app.kill('SIGTERM')
    expect(await app.ended()).toEqual({ code: 0, lines: ['opened', 'ready', 'last answer', 'closed'] })
  })

  it('cuts work off at SLEEK_STOP_TIMEOUT, says how much and exits 1', async () => {
    const app = entry(
      `const runtime = appRuntime({ layer: opened })
      await main({ runtime, serve: async () => {
        runtime.run(Effect.never).catch(() => {})
        console.log('ready')
      } })`,
      { SLEEK_STOP_TIMEOUT: '0.2' },
    )
    await app.prints('ready')
    app.kill('SIGTERM')
    expect(await app.ended()).toEqual({
      code: 1,
      lines: ['opened', 'ready', 'closed', 'Stopped with 1 unfinished'],
    })
  })

  // `npm start` passes on the Ctrl-C that the terminal has already sent to the whole group.
  it('takes a signal that arrives twice at once as one', async () => {
    const app = entry(`
      const runtime = appRuntime({ layer: opened })
      await main({ runtime, serve: async () => {
        void runtime.run(Effect.andThen(Effect.sleep(300), say('answered')))
        console.log('ready')
      } })`)
    await app.prints('ready')
    app.kill('SIGINT')
    await new Promise((resolve) => setTimeout(resolve, 20))
    app.kill('SIGINT')
    expect(await app.ended()).toEqual({ code: 0, lines: ['opened', 'ready', 'answered', 'closed'] })
  })

  it('ends at once on a second signal', async () => {
    const app = entry(`
      const runtime = appRuntime({ layer: Layer.merge(opened, Layer.effectDiscard(onStop(say('stopping')))) })
      await main({ runtime, serve: async () => {
        void runtime.run(Effect.never)
        console.log('ready')
      } })`)
    await app.prints('ready')
    app.kill('SIGTERM')
    await app.prints('stopping')
    await new Promise((resolve) => setTimeout(resolve, 700))
    app.kill('SIGTERM')
    expect(await app.ended()).toEqual({ code: 143, lines: ['opened', 'ready', 'stopping'] })
  })

  it('closes what was built when a signal comes during startup, and never serves', async () => {
    const app = entry(`
      const connecting = Layer.effectDiscard(Effect.andThen(say('connecting'), Effect.never))
      const runtime = appRuntime({ layer: Layer.provideMerge(connecting, opened) })
      await main({ runtime, serve: async () => console.log('ready') })`)
    await app.prints('connecting')
    app.kill('SIGTERM')
    expect(await app.ended()).toEqual({ code: 0, lines: ['opened', 'connecting', 'closed'] })
  })
})

describe.concurrent('a failed start', { timeout: 20_000 }, () => {
  const failing = (layer: string, env?: Record<string, string>) =>
    entry(
      `const failing = Layer.effectDiscard(${layer})
      await main({
        runtime: appRuntime({ layer: Layer.provideMerge(failing, opened) }),
        serve: async () => console.log('ready'),
      })`,
      env,
    ).ended()

  it.each([
    ['a missing setting', `Config.String('APP_SECRET')`, {}, 'APP_SECRET: missing or invalid'],
    [
      'an invalid setting',
      `Config.schema(Schema.String.check(Schema.isMinLength(20)), 'APP_SECRET')`,
      { APP_SECRET: 'hunter2' },
      'APP_SECRET: missing or invalid',
    ],
    [
      'a setting read in a Layer that dies of it',
      `Effect.orDie(Config.nested(Config.Number('PORT'), 'MAIL'))`,
      { MAIL_PORT: 'hunter2' },
      'MAIL_PORT: missing or invalid',
    ],
    [
      'a public value',
      `Effect.fail(Object.assign(new Error('hunter2'), { _tag: 'PublicValueError', key: 'PUBLIC_SITE', reason: 'invalid' }))`,
      {},
      'PUBLIC_SITE: invalid',
    ],
    [
      'a tagged error, with its reason',
      `Effect.fail(Object.assign(new Error('hunter2'), { _tag: 'SqlError', reason: { _tag: 'ConnectionError' } }))`,
      {},
      'Failed to start: SqlError (ConnectionError)',
    ],
    ['any other error', `Effect.die(new TypeError('hunter2'))`, {}, 'Failed to start: TypeError'],
    ['a value that is no error', `Effect.die('hunter2')`, {}, 'Failed to start: Error'],
  ])('names %s but no value, closes what was built and exits 1', async (_, layer, env, line) => {
    expect(await failing(layer, env as Record<string, string>)).toEqual({ code: 1, lines: ['opened', 'closed', line] })
  })

  it.each(['soon', '-1', 'Infinity'])('refuses SLEEK_STOP_TIMEOUT=%s before it builds anything', async (value) => {
    expect(await failing('Effect.void', { SLEEK_STOP_TIMEOUT: value })).toEqual({
      code: 1,
      lines: ['SLEEK_STOP_TIMEOUT: missing or invalid'],
    })
  })

  it('names a listener error by its code', async () => {
    const app = entry(`
      await main({ runtime: appRuntime({ layer: opened }), serve: async () => {
        throw Object.assign(new Error('address in use: hunter2'), { code: 'EADDRINUSE' })
      } })`)
    expect(await app.ended()).toEqual({ code: 1, lines: ['opened', 'Failed to start: EADDRINUSE', 'closed'] })
  })
})

describe.concurrent('a command', { timeout: 20_000 }, () => {
  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const)('is interrupted by %s, closes its Layers and exits %i', async (signal, code) => {
    const app = entry(`
      const runtime = appRuntime({ layer: opened })
      await main({ runtime, command: () =>
        runtime.run(Effect.onInterrupt(Effect.andThen(say('running'), Effect.never), () => say('interrupted')))
      })`)
    await app.prints('running')
    app.kill(signal)
    expect(await app.ended()).toEqual({ code, lines: ['opened', 'running', 'interrupted', 'closed'] })
  })

  it('ends by itself with 0, once the work it left running is done', async () => {
    const app = entry(`
      const runtime = appRuntime({ layer: opened })
      await main({ runtime, command: async () => {
        void runtime.run(Effect.andThen(Effect.sleep(100), say('left running')))
        console.log('done')
      } })`)
    expect(await app.ended()).toEqual({ code: 0, lines: ['opened', 'done', 'left running', 'closed'] })
  })

  it('rejects with its own error after its Layers close, and leaves no signal listener behind', async () => {
    const listeners = () => process.listenerCount('SIGINT') + process.listenerCount('SIGTERM')
    const before = listeners()
    const events: string[] = []
    const layer = Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => void events.push('closed'))))
    const error = new Error('no such Migration')
    const ran = runProcess({ runtime: appRuntime({ layer }), command: () => Promise.reject(error) })
    await expect(ran).rejects.toBe(error)
    expect(events).toEqual(['closed'])
    expect(listeners()).toBe(before)
  })
})
