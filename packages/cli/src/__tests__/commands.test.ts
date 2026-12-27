import { spawn } from 'node:child_process'
import { once } from 'node:events'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { main } from '../commands'

let cwd = ''
let out: string[] = []
const io = () => ({ cwd, out: (s: string) => out.push(s), err: (s: string) => out.push(`error: ${s}`) })
const read = (file: string) => fs.readFileSync(path.join(cwd, file), 'utf8')

beforeEach(() => {
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sleek-cli-'))
  out = []
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(cwd, { recursive: true, force: true })
})

describe('app runtime', () => {
  beforeEach(() => {
    vi.stubEnv('SLEEK_JOBS_WORKER', undefined)
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}')
    const vite = path.join(cwd, 'node_modules/vite')
    fs.mkdirSync(vite, { recursive: true })
    fs.writeFileSync(path.join(vite, 'package.json'), '{"main":"index.mjs"}')
    fs.writeFileSync(
      path.join(vite, 'index.mjs'),
      `
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
export function build({ root, build, ssr, plugins }) {
  if (!build.ssr) return
  const {input,output} = build.rollupOptions
  appendFileSync(join(root,'build.json'), JSON.stringify({input,output,ssr}))
  if (input.worker) appendFileSync(join(root,'worker.mjs'),plugins[0].load(plugins[0].resolveId(input.worker)).replace('virtual:sleek/server-app','./app.mjs'))
  appendFileSync(join(root,'web.mjs'),plugins[0].load(plugins[0].resolveId(input.index)).replace('@sleekstack/start/node','./node.mjs').replace('server.ts','server.mjs'))
}
export function createServer({ root }) {
  const log = (event) => appendFileSync(join(root, 'events'), event + '\\n')
  const layer = () => log(process.env.SLEEK_JOBS_WORKER === 'true' ? 'worker started' : 'migrated')
  const make = (layer) => {
    let started = false
    const context = async () => {
      if (!started) layer()
      started = true
    }
    return {
      context,
      runPromise: async (effect) => { await context(); return effect() },
      dispose: async () => log('disposed'),
    }
  }
  const modules = {
    '/server.ts': { app: {
      prerender: async () => ['/legacy'],
      prerenderReport: process.env.TEST_LEGACY ? undefined : async () => [
        { path: '/', status: 'stored' }, { path: '/de', status: 'failed', reason: 'invalidated' },
        { path: '/tag/a', status: 'stored' }, { path: '/de/tag/a', status: 'failed', reason: 'cookie' },
      ],
    } },
    effect: { ManagedRuntime: { make }, Layer: {} },
    'virtual:sleek/server-app': { default: { layer } },
    '@sleekstack/db': { dropAllTables: () => log('dropped') },
  }
  return { ssrLoadModule: async (id) => {
    if (id === 'virtual:sleek/server-app' && process.env.SLEEK_RUNTIME_PUBLIC === 'SECRET')
      throw Object.assign(Error('private value'), { _tag: 'PublicValueError', key: 'SECRET', reason: 'not-public' })
    return modules[id]
  }, close: async () => log('closed') }
}
`,
    )
  })

  it('prints committed paths and reports each failed target separately', async () => {
    expect(await main(['prerender'], io())).toBe(1)
    expect(out).toEqual(['prerendered /, /tag/a', 'error: /de: invalidated', 'error: /de/tag/a: cookie'])
  })

  it('accepts a legacy prerender list', async () => {
    vi.stubEnv('TEST_LEGACY', '1')
    expect(await main(['prerender'], io())).toBe(0)
    expect(out).toEqual(['prerendered /legacy'])
  })

  const build = async () => {
    vi.stubEnv('NODE_ENV', 'test')
    fs.writeFileSync(
      path.join(cwd, 'package.json'),
      JSON.stringify({ dependencies: { effect: '^4', local: 'workspace:*' } }),
    )
    expect(await main(['build'], io())).toBe(0)
  }

  it('builds named web and Worker entries with production externals', async () => {
    await build()
    expect(JSON.parse(read('build.json'))).toMatchObject({
      input: { index: expect.any(String), worker: expect.any(String) },
      output: { entryFileNames: '[name].js' },
      ssr: { noExternal: true, external: ['effect'] },
    })
    expect(out.join(' ')).toContain('dist/server/worker.js')
  })

  it('rejects a single origin pin before listening with locale domains', async () => {
    await build()
    fs.writeFileSync(
      path.join(cwd, 'server.mjs'),
      `export const app = { localeDomains: { en: 'https://en.test', de: 'https://de.test' } }`,
    )
    fs.writeFileSync(
      path.join(cwd, 'node.mjs'),
      `export function serve() { console.log('listening'); return { on() {} } }`,
    )
    const child = spawn(process.execPath, ['web.mjs'], {
      cwd,
      env: { ...process.env, SLEEK_PUBLIC_ORIGIN: 'https://en.test' },
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk
      })
    expect((await once(child, 'close'))[0]).toBe(1)
    expect(output.trim()).toBe('SLEEK_PUBLIC_ORIGIN: conflicting-origin')
  })

  it('does not listen or print the rejected value on web startup', async () => {
    await build()
    fs.writeFileSync(path.join(cwd, 'node.mjs'), `export function serve() { console.log('listening') }`)
    fs.writeFileSync(
      path.join(cwd, 'server.mjs'),
      `throw Object.assign(Error('private value'), { _tag: 'PublicValueError', key: 'PUBLIC_SITE', reason: 'invalid' })`,
    )
    const child = spawn(process.execPath, ['web.mjs'], { cwd })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk
      })
    expect((await once(child, 'close'))[0]).toBe(1)
    expect(output.trim()).toBe('PUBLIC_SITE: invalid')
  })

  it.each(['SIGINT', 'SIGTERM', 'failure'] as const)('acquires and releases the built Worker on %s', async (mode) => {
    await build()
    fs.mkdirSync(path.join(cwd, 'node_modules/effect'))
    fs.writeFileSync(path.join(cwd, 'node_modules/effect/package.json'), '{"main":"index.mjs"}')
    fs.writeFileSync(
      path.join(cwd, 'node_modules/effect/index.mjs'),
      `
      export const Layer = {}
      export const ManagedRuntime = { make: layer => ({context: layer, dispose: async () => console.log('disposed')}) }
    `,
    )
    fs.writeFileSync(
      path.join(cwd, 'app.mjs'),
      `
      const role = process.env.SLEEK_JOBS_WORKER
      export default {layer: async () => {
        if(process.env.FAIL) throw Error('private value')
        console.log('acquired', role)
      }}
    `,
    )
    const child = spawn(process.execPath, ['worker.mjs'], {
      cwd,
      // On thence, `process.execPath` runs a plain file only with `BUN_BE_BUN`.
      env: { BUN_BE_BUN: '1', SLEEK_JOBS_WORKER: 'false', FAIL: mode === 'failure' ? '1' : '' },
    })
    const closed = once(child, 'close')
    let log = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        log += chunk
      })
    try {
      if (mode !== 'failure') {
        await expect.poll(() => log).toContain('acquired true\nWorker ready')
        expect(child.kill(mode)).toBe(true)
      }
      expect((await closed)[0]).toBe(mode === 'failure' ? 1 : 0)
      expect(log.match(/disposed/g)).toHaveLength(1)
      expect(log).not.toContain('private value')
      if (mode === 'failure') expect(log).toContain('Worker failed')
    } finally {
      child.kill('SIGKILL')
    }
  })

  it.each(['jobs:work', 'db:migrate'])(
    'rejects invalid public values before acquiring services for %s',
    async (command) => {
      vi.stubEnv('SLEEK_RUNTIME_PUBLIC', 'SECRET')
      expect(await main([command], { ...io(), stopped: Promise.resolve() })).toBe(1)
      expect(read('events')).toBe('closed\n')
      expect(out).toEqual(['error: SECRET: not-public'])
    },
  )

  it('initializes the Layer for db:migrate', async () => {
    expect(await main(['db:migrate'], io())).toBe(0)
    expect(read('events')).toBe('migrated\ndisposed\nclosed\n')
    expect(out).toEqual(['migrated'])
  })

  it('initializes a new Layer after db:fresh drops the tables', async () => {
    expect(await main(['db:fresh', '--force'], io())).toBe(0)
    expect(read('events')).toBe('migrated\ndropped\ndisposed\nmigrated\ndisposed\nclosed\n')
    expect(out).toEqual(['dropped every table and migrated'])
  })

  it('starts the worker before reporting readiness and disposes it on stop', async () => {
    let stop!: () => void
    const stopped = new Promise<void>((resolve) => (stop = resolve))
    const output = io()
    expect(
      await main(['jobs:work'], {
        ...output,
        stopped,
        out: (message) => {
          expect(read('events')).toBe('worker started\n')
          output.out(message)
          stop()
        },
      }),
    ).toBe(0)
    expect(read('events')).toBe('worker started\ndisposed\nclosed\n')
    expect(out).toEqual(['working jobs and schedules: Ctrl-C to stop'])
  })
})

describe('make', () => {
  it('writes each kind of file where the app keeps it', async () => {
    const made = [
      ['make:page', 'reports/[id]'],
      ['make:route', 'api/reports'],
      ['make:rpc', 'reports-api'],
      ['make:module', 'billing'],
      ['make:job', 'billing/SendInvoice'],
      ['make:mail', 'billing/InvoiceReady'],
      ['make:listener', 'billing/on-paid', 'InvoicePaid'],
    ]
    for (const argv of made) expect(await main(argv, io())).toBe(0)
    expect(out).toEqual([
      'created app/reports/[id]/page.tsx',
      'created app/api/reports/route.ts',
      'created server/reports-api.rpc.ts',
      'created modules/billing/index.ts',
      'created modules/billing/domain/record.ts',
      'created modules/billing/services/send-invoice.ts',
      'created modules/billing/services/send-invoice.layer.ts',
      'created modules/billing/services/invoice-ready.tsx',
      'created modules/billing/services/on-paid.layer.ts',
    ])
    expect(read('modules/billing/services/send-invoice.layer.ts')).toContain(
      'export default handle(SendInvoice, sendInvoice)',
    )
    expect(read('modules/billing/domain/record.ts')).toContain('export const Billing = Schema.Struct')
    expect(read('modules/billing/services/on-paid.layer.ts')).toContain("import { InvoicePaid } from '..'")
    expect(read('app/reports/[id]/page.tsx')).toContain('<h1>Id</h1>')
    const route = read('app/api/reports/route.ts')
    expect(route).toContain('export default class extends Controller()')
    expect(route).toContain('*GET(): Gen<{ readonly ok: boolean }>')
  })

  it('numbers migrations after the newest, and never overwrites a file', async () => {
    expect(await main(['make:migration', 'init'], io())).toBe(0)
    expect(await main(['make:migration', 'addTags', '--dir', 'db/migrations'], io())).toBe(0)
    expect(await main(['make:migration', 'more'], io())).toBe(0)
    expect(await main(['make:page', 'x'], io())).toBe(0)
    expect(await main(['make:page', 'x'], io())).toBe(1)
    expect(out).toEqual([
      'created modules/shared/services/migrations/0001_init.ts',
      'created db/migrations/0001_add_tags.ts',
      'created modules/shared/services/migrations/0002_more.ts',
      'created app/x/page.tsx',
      'error: app/x/page.tsx already exists',
    ])
    expect(read('modules/shared/services/migrations/0002_more.ts')).toContain("'0002_more: not written yet'")
  })

  it("writes a migration from the Models' changes since the stored snapshot", async () => {
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}')
    fs.mkdirSync(path.join(cwd, 'node_modules/@sleekstack'), { recursive: true })
    fs.symlinkSync(path.resolve(__dirname, '../../../model'), path.join(cwd, 'node_modules/@sleekstack/model'))
    const models = (fields: string) => {
      fs.mkdirSync(path.join(cwd, 'modules/shared'), { recursive: true })
      fs.writeFileSync(
        path.join(cwd, 'modules/shared/models.ts'),
        `import { field, Model } from '@sleekstack/model'
export class Note extends Model<Note>()('notes', { id: field.id(), ${fields} }) {}
export const models = { Note }`,
      )
    }
    const migrations = 'modules/shared/services/migrations'
    models('body: field.text()')
    fs.mkdirSync(path.join(cwd, migrations), { recursive: true })
    fs.writeFileSync(path.join(cwd, migrations, '0001_init.ts'), '')
    expect(await main(['make:migration', 'baseline'], io())).toBe(0)
    expect(JSON.parse(read(`${migrations}/models.json`)).notes.columns.body).toEqual({ type: 'text' })

    models('body: field.text(), pinnedAt: field.text({ null: true }), title: field.text()')
    expect(await main(['make:migration', 'pin'], io())).toBe(0)
    expect(await main(['make:migration', 'data'], io())).toBe(0)
    expect(out).toEqual([
      `recorded the Models in ${migrations}/models.json as the baseline: the migrations there already make them`,
      `updated ${migrations}/models.json`,
      `created ${migrations}/0002_pin.ts`,
      `created ${migrations}/0003_data.ts`,
    ])
    const pin = read(`${migrations}/0002_pin.ts`)
    expect(pin).toContain('  // - notes.title: added without a default, so the rows already there need a value\n')
    expect(pin).toContain(`throw new Error('0002_pin: has changes to write by hand')`)
    expect(pin).toContain('      "ALTER TABLE \\"notes\\" ADD COLUMN \\"pinned_at\\" TEXT",')
    expect(JSON.parse(read(`${migrations}/models.json`)).notes.columns.pinned_at).toEqual({ type: 'text', null: true })
    // No change since the snapshot: the hand-written stub.
    expect(read(`${migrations}/0003_data.ts`)).toContain("'0003_data: not written yet'")
  })

  it('checks the Models against the snapshot, names renames, and writes each Migration with its down', async () => {
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}')
    fs.mkdirSync(path.join(cwd, 'node_modules/@sleekstack'), { recursive: true })
    fs.symlinkSync(path.resolve(__dirname, '../../../model'), path.join(cwd, 'node_modules/@sleekstack/model'))
    const models = (fields: string) => {
      fs.mkdirSync(path.join(cwd, 'modules/shared'), { recursive: true })
      fs.writeFileSync(
        path.join(cwd, 'modules/shared/models.ts'),
        `import { field, Model } from '@sleekstack/model'
export class Note extends Model<Note>()('notes', { id: field.id(), ${fields} }) {}
export const models = { Note }`,
      )
    }
    const migrations = 'modules/shared/services/migrations'
    models('body: field.text(), createdAt: field.text()')
    expect(await main(['make:migration', '--check'], io())).toBe(2)
    expect(await main(['make:migration', 'init'], io())).toBe(0)
    expect(await main(['make:migration', '--check'], io())).toBe(0)

    models('text: field.text(), createdAt: field.datetime()')
    expect(await main(['make:migration', '--check'], io())).toBe(1)
    expect(out).toContain('error: the Models changed without a Migration: run `sleekstack make:migration <name>`')
    expect(await main(['make:migration', 'rename', '--rename', 'notes.body=text'], io())).toBe(0)
    expect(await main(['make:migration', '--check'], io())).toBe(0)
    const rename = read(`${migrations}/0002_rename.ts`)
    const [up, down] = rename.split('export function* down()')
    expect(up).toContain('ALTER TABLE \\"notes\\" RENAME COLUMN \\"body\\" TO \\"text\\"')
    expect(up).toContain('TYPE TIMESTAMPTZ(3)')
    expect(down).toContain('ALTER TABLE \\"notes\\" RENAME COLUMN \\"text\\" TO \\"body\\"')
    expect(down).toContain('TYPE TEXT USING to_char')
    expect(rename).not.toContain('by hand')
    expect(await main(['make:migration', 'bad', '--rename', 'notes.body'], io())).toBe(2)
  })

  it('prints the usage for a malformed argument or an unknown command', async () => {
    expect(await main(['make:job', 'NoModule'], io())).toBe(2)
    expect(await main(['make:nothing'], io())).toBe(2)
    expect(out[0]).toBe('error: Usage: sleekstack make:job <module>/<Name>')
    expect(out[1]).toContain('make:page <path>')
  })
})
