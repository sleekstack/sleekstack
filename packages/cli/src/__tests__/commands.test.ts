import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { main } from '../commands'

let cwd = ''
let out: string[] = []
const io = () => ({ cwd, out: (s: string) => out.push(s), err: (s: string) => out.push(`error: ${s}`) })
const read = (file: string) => fs.readFileSync(path.join(cwd, file), 'utf8')

beforeEach(() => {
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sleek-cli-'))
  out = []
})
afterEach(() => fs.rmSync(cwd, { recursive: true, force: true }))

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
