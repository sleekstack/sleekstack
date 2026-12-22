import { Config, Data, Effect, Option, Schema } from 'effect'
import { PublicOrigin, type PublicDeclarations } from './client.js'

/** Identifies the rejected configuration key and reason without exposing its value. */
export class PublicValueError extends Data.TaggedError('PublicValueError')<{
  readonly key: string
  readonly reason: 'not-public' | 'undeclared' | 'missing' | 'invalid' | 'conflicting-origin'
}> {
  override get message() {
    return `${this.key}: ${this.reason}`
  }
}

const read = (key: string) =>
  Config.option(Config.String(key)).pipe(
    Effect.mapError(() => new PublicValueError({ key, reason: 'invalid' })),
    Effect.map(Option.getOrUndefined),
  )

/** Resolve once before acquiring services. Only the transfer record belongs in the document. */
export const resolvePublicValues = <D extends PublicDeclarations>(declarations: D, originKey?: keyof D & string) =>
  Effect.gen(function* () {
    const selector = 'SLEEK_RUNTIME_PUBLIC'
    const list = (yield* read(selector))?.trim()
    const selected = new Set(list ? list.split(',').map((key) => key.trim()) : [])
    const entries = Object.entries(declarations)
    for (const key of [...Object.keys(declarations), ...selected]) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key))
        return yield* new PublicValueError({ key: selector, reason: 'invalid' })
      if (!key.startsWith('PUBLIC_')) return yield* new PublicValueError({ key, reason: 'not-public' })
      if (!Object.hasOwn(declarations, key)) return yield* new PublicValueError({ key, reason: 'undeclared' })
    }
    const values: Record<string, string> = {}
    const transfer: Record<string, string> = {}
    for (const [key, declaration] of entries) {
      if (!selected.has(key) && declaration.build === undefined) continue
      const raw = selected.has(key) ? yield* read(key) : declaration.build
      if (raw === undefined) return yield* new PublicValueError({ key, reason: 'missing' })
      if (!raw.trim()) return yield* new PublicValueError({ key, reason: 'invalid' })
      const decoded = yield* Effect.try({
        try: () => Schema.decodeUnknownSync(declaration.schema)(raw),
        catch: () => new PublicValueError({ key, reason: 'invalid' }),
      })
      values[key] = decoded
      if (selected.has(key)) transfer[key] = decoded
    }
    if (originKey) {
      const pin = yield* read('SLEEK_PUBLIC_ORIGIN')
      if (pin && Option.getOrUndefined(Schema.decodeOption(PublicOrigin)(pin)) !== values[originKey])
        return yield* new PublicValueError({ key: originKey, reason: 'conflicting-origin' })
    }
    return Object.freeze({
      values: Object.freeze(values) as Readonly<Record<string, string>> & {
        readonly [K in keyof D as D[K] extends { build: string } ? K : never]: string
      },
      transfer: Object.freeze(transfer),
    })
  })
