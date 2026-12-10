// The same article round trip on SQLite and on Postgres: the migrations and the queries hold in both dialects. The
// Postgres run needs a server, such as CI's service: `CONDUIT_TEST_POSTGRES_URL=postgres://postgres@localhost:5432/conduit`.
import { dropAllTables } from '@sleekstack/db'
import { runPending } from '@sleekstack/jobs'
import { SentMail } from '@sleekstack/mail'
import { Notifications } from '@sleekstack/notifications'
import { testRunner } from '@sleekstack/testing'
import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { articleFactory } from '../modules/articles/services/factories'
import { addComment, listComments } from '../modules/comments/services/comments'
import { userFactory } from '../modules/identity/services/factories'
import { Db } from '../modules/shared/services/db'
import { follow, login, profile } from '../modules/identity/services/identity'
import { articles } from './articles-effects'
import { actingAs, testAppOn } from './support'

const postgres = process.env.CONDUIT_TEST_POSTGRES_URL

describe.each([
  ['SQLite', ':memory:'],
  ['Postgres', postgres],
])('%s', (dialect, url) => {
  it.skipIf(!url)('creates and reads a tagged article, favorited, followed and commented', async () => {
    const run = testRunner(testAppOn(url!))
    if (dialect === 'Postgres') await run(dropAllTables)
    const result = await run(
      Effect.gen(function* () {
        const ann = yield* userFactory.create({ username: 'Ann' })
        const bob = yield* userFactory.create({ username: 'bob' })
        // Logins and profile lookups ignore case in both dialects.
        yield* login({ email: ann.email.toUpperCase(), password: 'password' })
        yield* actingAs(bob.token)(follow('ANN'))
        const first = yield* actingAs(ann.token)(articleFactory.create({ title: 'Same', tagList: ['b', 'a'] }))
        const second = yield* actingAs(ann.token)(articleFactory.create({ title: 'Same', tagList: [] }))
        yield* actingAs(bob.token)(articles.favorite(first.slug))
        yield* actingAs(bob.token)(addComment(first.slug, { body: 'Nice' }))
        const tagged = yield* actingAs(bob.token)(articles.list({ tag: 'a' }))
        return {
          slugs: [first.slug, second.slug],
          tagged: tagged.articles.map((a) => [a.slug, a.tagList, a.favorited, a.favoritesCount, a.author.following]),
          count: tagged.articlesCount,
          untagged: (yield* actingAs(undefined)(articles.get(second.slug))).tagList,
          comments: (yield* actingAs(bob.token)(listComments(first.slug))).map((c) => [c.body, c.author.following]),
          following: (yield* actingAs(bob.token)(profile('ann'))).following,
          // The queued welcome mails and the follow and comment notifications, run by the queue in the same database.
          jobs: yield* runPending,
          mails: (yield* SentMail).length,
          unread: yield* Effect.flatMap(Effect.zip(Db, Notifications), ([sql, n]) =>
            Effect.flatMap(sql<{ id: number }>`SELECT id FROM users WHERE username = 'Ann'`, ([row]) =>
              n.unread(row!.id),
            ),
          ),
        }
      }),
    )
    expect(result).toEqual({
      slugs: ['same', 'same-2'],
      tagged: [['same', ['a', 'b'], true, 1, true]],
      count: 1,
      untagged: [],
      comments: [['Nice', false]],
      following: true,
      jobs: 6,
      mails: 6,
      unread: 2,
    })
  })
})
