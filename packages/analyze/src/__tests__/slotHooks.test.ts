import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
/** Exported names in a source file whose declaration takes a slot at runtime. */
const slotHooks = (rel: string) =>
  read(rel)
    .split(/\n(?=export )/)
    .filter((chunk) => chunk.includes('takeSlot('))
    .map((chunk) => /^export (?:const|function) (\w+)/.exec(chunk)?.[1])

const RECORD = '../../../record/src/'

describe('slot hooks', () => {
  it('the analyzer checks exactly the hooks that take a slot at runtime, in ui and in @sleekstack/record', () => {
    const runtime = [
      ...slotHooks('../../../ui/src/reactive.ts'),
      ...readdirSync(new URL(RECORD, import.meta.url))
        .filter((f) => f.endsWith('.ts'))
        .flatMap((f) => slotHooks(RECORD + f)),
    ]
    const analyzed = [...read('../components.ts').matchAll(/'((?:ui\/reactive|record\/\w+)#\w+)'\) checkSlot/g)].map(
      (m) => m[1]!,
    )
    const declared = analyzed.map((a) => a.split('#')[1])
    expect(runtime).toContain('useDraft')
    expect(declared.sort()).toEqual(runtime.sort())
  })
})
