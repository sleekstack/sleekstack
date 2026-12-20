import { makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Effect, Option, Schema } from 'effect'
import { expect, it } from 'vitest'
import { Comment, CommentRecord, evictComments, pushComment, validateNewComment } from '../modules/comments'
import {
  Account,
  AccountRecord,
  Profile,
  pushAccount,
  validateLoginUser,
  validateNewUser,
  validateUpdateUser,
} from '../modules/identity'
import { AccountAdapter } from '../modules/identity/domain/ports'

it('keeps credentials out of Account Records and private fields out of public profiles', () => {
  const account = { username: 'ada', email: 'ada@example.org', bio: null, image: null }
  const input = { ...account, token: 'private', password: 'secret', passwordHash: 'private', sessionEpoch: 9 }
  expect(Account).toBe(AccountRecord.schema)
  expect(Schema.decodeUnknownSync(Account)(input)).toEqual(account)
  expect(AccountRecord.draft.create(input)).toEqual(account)
  expect(Schema.decodeUnknownSync(Profile)({ ...input, following: true })).toEqual({
    username: 'ada',
    bio: null,
    image: null,
    following: true,
  })
  expect(Effect.runSync(validateNewUser(input))).toEqual({ username: 'ada', email: account.email, password: 'secret' })
  expect(Effect.runSync(validateLoginUser(input))).toEqual({ email: account.email, password: 'secret' })
})

it('finds and updates one Account Record by username without storing credentials or a synthetic id', async () => {
  const account = { username: 'ada', email: 'ada@example.org', bio: null, image: null }
  const updated = { ...account, bio: 'Updated' }
  const input = { ...updated, token: 'private' }
  const store = makeAtomStore()
  const held = AccountRecord.atom(account.username)
  try {
    const found = await Effect.runPromise(
      AccountRecord.find(account.username).pipe(
        Effect.provideService(AccountAdapter, { find: () => Effect.succeed(account) }),
        Effect.provideService(Store, store),
      ),
    )
    expect(found).toEqual(account)
    expect(store.get(held)).toEqual(Option.some(account))
    await Effect.runPromise(Effect.provideService(pushAccount(input), Store, store))
    expect(store.get(held)).toEqual(Option.some(updated))
  } finally {
    await store.dispose()
  }
})

it('keeps omitted fields absent and distinguishes an unchanged password from a blank one', () => {
  const input = { image: null, password: '', sessionEpoch: 7, token: 'other' }
  expect(Effect.runSync(validateUpdateUser(input))).toEqual({ image: null, password: '' })
  const failure = Effect.runSync(Effect.flip(validateUpdateUser({ email: ' ', username: '', password: '\t' })))
  expect(failure.reasons).toEqual({ email: 'blank', username: 'blank', password: 'blank' })
})

it('only accepts comment text from the caller, and allows an empty Draft but not an empty post', () => {
  const fields = { body: 'Text', id: 99, author: { username: 'other' }, authorId: 1, articleId: 2 }
  expect(Comment).toBe(CommentRecord.schema)
  expect(Comment.fields.author).toBe(Profile)
  expect(CommentRecord.draft.create(fields)).toEqual({ body: 'Text' })
  expect(Effect.runSync(validateNewComment(fields))).toEqual({ body: 'Text' })
  expect(Schema.decodeUnknownSync(CommentRecord.draftSchema)({ body: '' })).toEqual({ body: '' })
  expect(Effect.runSync(Effect.flip(validateNewComment({ body: ' ' })))).toMatchObject({
    _tag: 'ValidationError',
    errors: { body: ["can't be blank"] },
    reasons: { body: 'blank' },
  })
})

it('pushes and evicts a Comment Record by its numeric id without a find operation', async () => {
  const author = { username: 'ada', bio: null, image: null, following: false }
  const comment = {
    id: 7,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: 'Text',
    author,
  }
  const store = makeAtomStore()
  const held = CommentRecord.atom(comment.id)
  try {
    expect(CommentRecord).not.toHaveProperty('find')
    expect(Effect.runSync(Effect.provideService(pushComment(comment), Store, store))).toEqual(comment)
    expect(store.get(held)).toEqual(Option.some(comment))
    Effect.runSync(Effect.provideService(evictComments, Store, store))
    expect(store.get(held)).toEqual(Option.none())
  } finally {
    await store.dispose()
  }
})
