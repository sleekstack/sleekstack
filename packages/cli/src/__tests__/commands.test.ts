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
    effect: { ManagedRuntime: { make }, Layer: {} },
    'virtual:sleek/server-app': { default: { layer } },
    '@sleekstack/db': { dropAllTables: () => log('dropped') },
  }
  return { ssrLoadModule: async (id) => modules[id], close: async () => log('closed') }
}
`,
    )
  })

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
      'created modules/billing/domain/model.ts',
      'created modules/billing/services/send-invoice.ts',
      'created modules/billing/services/send-invoice.layer.ts',
      'created modules/billing/services/invoice-ready.tsx',
      'created modules/billing/services/on-paid.layer.ts',
    ])
    expect(read('modules/billing/services/send-invoice.layer.ts')).toContain(
      'export default handle(SendInvoice, sendInvoice)',
    )
    expect(read('modules/billing/domain/model.ts')).toContain('export const Billing = Schema.Struct')
    expect(read('modules/billing/services/on-paid.layer.ts')).toContain("import { InvoicePaid } from '..'")
    expect(read('app/reports/[id]/page.tsx')).toContain('<h1>Id</h1>')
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

  it('prints the usage for a malformed argument or an unknown command', async () => {
    expect(await main(['make:job', 'NoModule'], io())).toBe(2)
    expect(await main(['make:nothing'], io())).toBe(2)
    expect(out[0]).toBe('error: Usage: sleekstack make:job <module>/<Name>')
    expect(out[1]).toContain('make:page <path>')
  })
})
