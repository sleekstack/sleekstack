import { Effect, Schema } from 'effect'
import { expect, expectTypeOf, it } from 'vitest'
import { Article, ArticleDraft, validateNewArticle, validateUpdateArticle } from '../modules/articles'

it('autosaves unfinished fields but reports every blank field on publish', () => {
  expectTypeOf<typeof ArticleDraft.Type>().toEqualTypeOf<{
    readonly title: string
    readonly body: string
    readonly description: string
    readonly tagList: readonly string[]
  }>()
  const input = { title: '  ', description: 'About', body: '\n', tagList: [] }
  expect(Schema.decodeUnknownSync(ArticleDraft)(input)).toEqual(input)
  const failure = Effect.runSync(Effect.flip(validateNewArticle(input)))
  expect(failure).toMatchObject({
    _tag: 'ValidationError',
    errors: { title: ["can't be blank"], body: ["can't be blank"] },
    reasons: { title: 'blank', body: 'blank' },
  })
  expect(Effect.runSync(Effect.flip(validateUpdateArticle({ body: ' ' }))).errors).toEqual({ body: ["can't be blank"] })
})

it('keeps partial updates partial and projects writes onto article fields only', () => {
  const fields = { title: 'Hello', description: 'About', body: 'Text' }
  const input = { ...fields, slug: 'other', author: { username: 'admin' }, favoritesCount: 100, tag: 'pending' }
  expect(Effect.runSync(validateNewArticle(input))).toEqual(fields)
  expect(Effect.runSync(validateUpdateArticle({ body: 'New' }))).toEqual({ body: 'New' })
  expect(Schema.decodeUnknownSync(Article.querySchema)({ tag: 'news', limit: '1' })).toEqual({
    tag: 'news',
    limit: '1',
  })
})
