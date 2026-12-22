import * as fs from 'node:fs'
import * as path from 'node:path'
import { expect, it } from 'vitest'
import { analyzeComponents } from '../index'

it('checks Slot imports, inventory and component requirements under the owning layout', () => {
  const fixtures = path.join(__dirname, 'fixtures')
  const root = fs.mkdtempSync(path.join(fixtures, 'slot-'))
  try {
    fs.cpSync(path.join(fixtures, 'ui-router-file-routes'), root, { recursive: true })
    const routes = path.join(root, 'routes')
    const candidate = '@side/tag/[tag]/page.tsx'
    fs.mkdirSync(path.dirname(path.join(routes, candidate)), { recursive: true })
    fs.writeFileSync(
      path.join(routes, candidate),
      `import { Db, Boom } from '../../../../tags'
export default function* Side(){ yield* Db; yield* new Boom(); return <aside/> }`,
    )
    const file = path.join(routes, 'routes.gen.d.ts')
    const initial = fs.readFileSync(file, 'utf8')
    const check = () => analyzeComponents({ project: path.join(root, 'tsconfig.files.json') }).errors
    const messages = () =>
      check()
        .map((e) => e.message)
        .join(' ')
    expect(messages()).toContain(candidate)
    const inventory = (pattern: string, source: string) =>
      fs.writeFileSync(
        file,
        initial.replace(
          '  export const pages:',
          `  export type SlotPages = [["layout.tsx", "side", "${pattern}", typeof import("./${source}")]]\n  export const pages:`,
        ),
      )
    inventory('/tag/:tag', 'gone.tsx')
    expect(messages()).toContain('gone.tsx')
    inventory('/wrong', candidate)
    expect(messages()).toContain('disagrees')
    inventory('/tag/:tag', candidate)
    expect(
      check()
        .filter((e) => e.file.endsWith(candidate))
        .map((e) => e.code),
    ).toEqual(expect.arrayContaining(['MissingDependency', 'UnhandledError']))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
