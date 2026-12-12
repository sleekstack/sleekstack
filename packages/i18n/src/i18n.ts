import { Base } from '@sleekstack/router'
import { Effect, Schema } from 'effect'

/** A message that depends on a count: one form per plural category the language uses, `other` always. */
export interface Plural {
  readonly zero?: string
  readonly one?: string
  readonly two?: string
  readonly few?: string
  readonly many?: string
  readonly other: string
}

/** A message: text with `{name}` variables, or a `Plural`. */
export type Message = string | Plural

/** A locale's messages by key. */
export type Catalog = { readonly [key: string]: Message }

/** What a message's variables may be: a number is formatted for the locale. */
export type Vars = Readonly<Record<string, string | number>>

const PluralSchema = Schema.Struct({
  zero: Schema.optional(Schema.String),
  one: Schema.optional(Schema.String),
  two: Schema.optional(Schema.String),
  few: Schema.optional(Schema.String),
  many: Schema.optional(Schema.String),
  other: Schema.String,
})

const varsOf = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join()

/**
 * The Schema a translation of `source` decodes with: every key of `source`, each a plural where `source`'s is one, else
 * text with the same `{name}` variables. Decode it with `onExcessProperty: 'error'` to refuse unknown keys.
 */
export const catalogSchema = <C extends Catalog>(source: C): Schema.Codec<C, unknown> =>
  Schema.Struct(
    Object.fromEntries(
      Object.entries(source).map(([key, message]) => [
        key,
        typeof message === 'string'
          ? Schema.String.pipe(
              Schema.check(
                Schema.makeFilter((text) => varsOf(text) === varsOf(message) || `needs the variables of "${message}"`),
              ),
            )
          : PluralSchema,
      ]),
    ),
  ) as unknown as Schema.Codec<C, unknown>

/** Formats messages, dates and numbers for one locale. */
export interface Translator<C extends Catalog> {
  readonly locale: string
  /** The message at `key` with its variables filled; a plural picks its form by `vars.count`. */
  readonly t: (key: keyof C & string, vars?: Vars) => string
  /** A date, in UTC unless `options.timeZone` says otherwise, so the server and every browser show the same. */
  readonly date: (date: Date | number | string, options?: Intl.DateTimeFormatOptions) => string
  readonly number: (n: number, options?: Intl.NumberFormatOptions) => string
}

/** A `Translator` over `catalog` for `locale`. */
export const translator = <C extends Catalog>(locale: string, catalog: C): Translator<C> => {
  const plurals = new Intl.PluralRules(locale)
  const number = (n: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options).format(n)
  const fill = (text: string, vars: Vars) =>
    text.replace(/\{(\w+)\}/g, (whole, name: string) => {
      const value = vars[name]
      return value === undefined ? whole : typeof value === 'number' ? number(value) : value
    })
  return {
    locale,
    t: (key, vars = {}) => {
      const message = catalog[key]!
      if (typeof message === 'string') return fill(message, vars)
      const count = Number(vars['count'] ?? 0)
      return fill(message[plurals.select(count) as keyof Plural] ?? message.other, vars)
    },
    date: (date, options = { dateStyle: 'long' }) =>
      new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(new Date(date)),
    number,
  }
}

/** A source catalog and its translations, each checked against it. */
export interface Messages<C extends Catalog> {
  /** Every locale: the source's first. */
  readonly locales: ReadonlyArray<string>
  readonly translator: (locale: string) => Translator<C>
  /** The render's translator: the locale its router `Base` names (`/de` is `de`), else the source's. */
  readonly use: Effect.Effect<Translator<C>>
}

/**
 * `source`, in `locale`, with its `translations` by locale. Each translation is decoded with `catalogSchema(source)`
 * when this runs (at module load): a missing or unknown key, a plural where text belongs or a changed variable throws
 * the `SchemaError`, so a broken catalog never starts.
 */
export const messages = <C extends Catalog>(
  locale: string,
  source: C,
  translations: Readonly<Record<string, unknown>>,
): Messages<C> => {
  const decode = Schema.decodeUnknownSync(catalogSchema(source), { onExcessProperty: 'error' })
  const all = new Map<string, Translator<C>>([[locale, translator(locale, source)]])
  for (const [other, catalog] of Object.entries(translations)) all.set(other, translator(other, decode(catalog)))
  const translatorOf = (l: string) => all.get(l) ?? all.get(locale)!
  return {
    locales: [...all.keys()],
    translator: translatorOf,
    use: Effect.map(Base, (base) => translatorOf(base.slice(1))),
  }
}

/**
 * The locale of `locales` an `Accept-Language` header prefers: by quality, an exact tag before a language match
 * (`de-AT` takes `de`); `fallback` when none is offered.
 */
export const negotiate = <L extends string>(header: string | null, locales: ReadonlyArray<L>, fallback: L): L => {
  const wanted = (header ?? '')
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean)
      return { tag: tag.toLowerCase(), q: q === undefined ? 1 : Number(q) }
    })
    .filter((w) => w.tag && w.tag !== '*' && w.q > 0)
    .sort((a, b) => b.q - a.q)
  for (const { tag } of wanted) {
    const found =
      locales.find((l) => l.toLowerCase() === tag) ?? locales.find((l) => l.toLowerCase() === tag.split('-')[0])
    if (found) return found
  }
  return fallback
}
