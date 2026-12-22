import { Base, Locale } from '@sleekstack/router'
import { Effect, Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { catalog, messages, negotiate, supportedChoice, translator } from '../index'

it('rejects duplicate task messages before building a catalog', () => {
  expect(() =>
    catalog([
      ['editor.title', 'Title'],
      ['editor.title', 'Other'],
    ]),
  ).toThrow(/editor.title/)
})

it('decodes only exact supported choices, not regional preferences', () => {
  const decode = Schema.decodeUnknownOption(supportedChoice(['en', 'de']))
  expect(['en', 'de', 'de-AT', 'DE', '', null].map((v) => decode(v)._tag)).toEqual([
    'Some',
    'Some',
    'None',
    'None',
    'None',
    'None',
  ])
})

const en = {
  hello: 'Hello, {name}',
  articles: { one: '{count} article', other: '{count} articles' },
}

describe('translator', () => {
  const t = translator('en', en)
  const de = translator('de', { hello: 'Hallo, {name}', articles: { one: 'ein Artikel', other: '{count} Artikel' } })

  it('fills variables and picks the plural form by count, formatting numbers for the locale', () => {
    expect(t.t('hello', { name: 'Ann' })).toBe('Hello, Ann')
    expect([t.t('articles', { count: 1 }), t.t('articles', { count: 1200 })]).toEqual(['1 article', '1,200 articles'])
    expect([de.t('articles', { count: 1 }), de.t('articles', { count: 1200 })]).toEqual([
      'ein Artikel',
      '1.200 Artikel',
    ])
  })

  it('formats dates in UTC by default, so every time zone shows the same day', () => {
    expect(t.date('2026-01-20T23:30:00Z')).toBe('January 20, 2026')
    expect(de.date('2026-01-20T23:30:00Z')).toBe('20. Januar 2026')
    expect(de.number(1234.5)).toBe('1.234,5')
  })
})

describe('messages', () => {
  const de = { hello: 'Hallo, {name}', articles: { one: '{count} Artikel', other: '{count} Artikel' } }

  it('uses the mapped locale even without a Base', () => {
    const m = messages('en', en, { de })
    expect(Effect.runSync(Effect.provideService(m.use, Locale, 'de')).t('hello', { name: 'A' })).toBe('Hallo, A')
  })

  it('takes the render locale from the router Base', () => {
    const m = messages('en', en, { de })
    const at = (base: string) => Effect.runSync(Effect.provideService(m.use, Base, base)).t('hello', { name: 'A' })
    expect([m.locales, at(''), at('/de'), at('/fr')]).toEqual([['en', 'de'], 'Hello, A', 'Hallo, A', 'Hello, A'])
  })

  it.each([
    ['a missing plural form', { ...de, articles: { other: '{count} Artikel' } }],
    ['a changed plural variable', { ...de, articles: { ...de.articles, one: '{n} Artikel' } }],
    ['a missing key', { hello: 'Hallo, {name}' }],
    ['an unknown key', { ...de, bye: 'Tschüss' }],
    ['a changed variable', { ...de, hello: 'Hallo, {nom}' }],
    ['text where a plural belongs', { ...de, articles: 'Artikel' }],
  ])('refuses a translation with %s', (_, broken) => {
    expect(() => messages('en', en, { de: broken })).toThrow(/Missing key|is missing|is unexpected|variables|Expected/)
  })
})

describe('negotiate', () => {
  it.each([
    ['de-AT,de;q=0.9,en;q=0.8', 'de'],
    ['en-US,en;q=0.9,de;q=0.8', 'en'],
    ['fr, de;q=0.5', 'de'],
    ['fr, *;q=0.5', 'en'],
    ['de;q=0, en;q=0.1', 'en'],
    [null, 'en'],
  ])('%s → %s', (header, locale) => {
    expect(negotiate(header, ['en', 'de'], 'en')).toBe(locale)
  })
})
