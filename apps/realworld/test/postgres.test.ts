// The Postgres cases drop all tables. Point CONDUIT_TEST_POSTGRES_URL only at a disposable test database.
import { database, dropAllTables, type Migration } from '@sleekstack/db'
import { runPending } from '@sleekstack/jobs'
import { SentMail } from '@sleekstack/mail'
import { Notifications } from '@sleekstack/notifications'
import { testRunner } from '@sleekstack/testing'
import { Storage } from '@sleekstack/storage'
import { Effect, Layer, Option } from 'effect'
import { describe, expect, it, vi } from 'vitest'
import { start } from '@sleekstack/start'
import { Cache } from '@sleekstack/cache'
import { asViewer, SESSION } from '../modules/identity/services/session'
import sharp from 'sharp'
import type { EditorState } from '../modules/articles'
import { checkCoverExport, checkPublishedCover, coverPaths, liveDimensions } from './cover-export'

import { articleFactory } from '../modules/articles/services/factories'
import * as comments from '../server/comments-api.rpc'
import { userFactory } from '../modules/identity/services/factories'
import { Db, DbLive, migrations } from '../modules/shared/services/db'
import { articles } from './articles-effects'
import { readCover } from '../modules/articles/services/covers'
import { Articles } from '../modules/articles/services/articles'
import { ArticleRepository } from '../modules/articles/services/article-repository'
import { ArticleTagRepository } from '../modules/articles/services/article-tag-repository'
import { CoverRepository } from '../modules/articles/services/cover-repository'
import { Covers } from '../modules/articles/services/covers'
import { DraftRepository } from '../modules/articles/services/draft-repository'
import { FavoriteRepository } from '../modules/articles/services/favorite-repository'
import { TagRepository } from '../modules/articles/services/tag-repository'
import { FollowRepository } from '../modules/identity/services/follow-repository'
import { UserFollowed } from '../modules/identity'
import { eventsLayer, listen } from '@sleekstack/events'
import { UserRepository } from '../modules/identity/services/user-repository'
import { coverKey } from '../modules/shared/models'
import { actingAs, coverAuthors, testAppOn, drafts, identity, updateUser } from './support'

const follow = identity.follow
const login = identity.login
const profile = identity.profile
const register = identity.register
const unfollow = identity.unfollow
const savedDraft = drafts.saved
const saveDraft = drafts.save

// A Migration is an Effect or a `function*`.
const migrate = (m: Migration) => (Effect.isEffect(m) ? m : Effect.gen(m))

// Effect's default ConfigProvider snapshots the environment on first use, before the second Dialect runs.
let httpDatabase = ':memory:'
vi.mock('../modules/shared/services/db.layer', () => ({
  default: Layer.unwrap(Effect.sync(() => DbLive(httpDatabase))),
}))
vi.mock('../modules/shared/services/realtime.layer', async () => ({
  default: (await import('@sleekstack/realtime')).memoryRealtime,
}))
vi.mock('../modules/shared/services/storage.layer', async () => ({
  default: (await import('@sleekstack/storage')).memoryStorage(),
}))

const file = {
  name: 'cover.png',
  type: 'image/png',
  extension: 'png',
  data: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
}
const postgres = process.env.CONDUIT_TEST_POSTGRES_URL

describe.each([
  ['SQLite', ':memory:'],
  ['Postgres', postgres],
])('%s', (dialect, url) => {
  it.skipIf(!url)('upgrades only owned draft targets and rejects invalid covers', async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* Db
        if (dialect === 'Postgres') yield* dropAllTables
        const steps = Object.entries(migrations).sort(([a], [b]) => a.localeCompare(b))
        for (const [, step] of steps.slice(0, 5)) yield* migrate(step)
        yield* sql`INSERT INTO users (id,email,username,password_hash) VALUES (1,'a','a','h'),(2,'b','b','h')`
        yield* sql`INSERT INTO articles (slug,title,description,body,author_id,created_at,updated_at) VALUES ('old','t','d','b',1,'','')`
        yield* sql`INSERT INTO drafts VALUES (1,'old','mine','','','[]',''),(2,'old','foreign','','','[]',''),(1,'gone','gone','','','[]','')`
        expect(steps[5]?.[0]).toContain('article_covers')
        yield* migrate(steps[5]![1])
        expect(yield* sql`SELECT cover_key FROM articles`).toEqual([{ cover_key: null }])
        const rows = yield* sql<{
          article_id: number | null
          revision: string
          cover_action: string
        }>`SELECT * FROM drafts ORDER BY title`
        expect(rows.map((r) => r.article_id)).toEqual([null, null, 1])
        expect(new Set(rows.map((r) => r.revision)).size).toBe(3)
        expect(rows.every((r) => r.cover_action === 'keep')).toBe(true)
        for (const [action, key] of [
          ['keep', 'k'],
          ['remove', 'k'],
          ['replace', null],
          ['unknown', null],
        ] as const) {
          expect(
            yield* Effect.isFailure(sql`UPDATE drafts SET cover_action=${action}, cover_key=${key} WHERE title='mine'`),
          ).toBe(true)
        }
        if (dialect === 'Postgres') yield* dropAllTables
      }).pipe(Effect.provide(database({ url: url! }))),
    )
  })

  const scenario = async () => {
    const run = testRunner(testAppOn(url!))
    if (dialect === 'Postgres') await run(dropAllTables)
    return run
  }
  const text = { title: 'Original', description: 'd', body: 'b', tagList: ['travel'] }
  it.skipIf(!url)('publishes the acknowledged cover and keeps it on plain edits and rename', async () => {
    const run = await scenario()
    await run(function* () {
      const { author, other, visitor } = yield* coverAuthors()
      const empty = yield* author(savedDraft(''))
      expect(empty).toMatchObject({ revision: '', draft: null })
      const plain = yield* other(articles.create(text))
      expect(plain).not.toHaveProperty('coverUrl')
      const saved = yield* author(saveDraft(empty, text, file))
      const published = yield* author(articles.create(text, saved))
      expect(published.coverUrl).toMatch(/^\/covers\//)
      expect((yield* author(savedDraft(''))).draft).toBeNull()
      const renamed = yield* author(articles.update(published.slug, { title: 'Moved' }))
      expect((yield* visitor(articles.get(renamed.slug))).coverUrl).toBe(published.coverUrl)
      expect((yield* Effect.flip(visitor(articles.get(published.slug))))._tag).toBe('NotFound')
      const edit = yield* other(savedDraft(plain.slug))
      const staged = yield* other(saveDraft(edit, text, file))
      expect((yield* other(articles.update(plain.slug, text, staged))).coverUrl).toMatch(/^\/covers\//)
    })
  })

  it.skipIf(!url)('accepts only one concurrent save for an acknowledged revision', async () => {
    const run = await scenario()
    await run(function* () {
      const { author } = yield* coverAuthors()
      const ref = yield* author(saveDraft(yield* author(savedDraft('')), text))
      const results = yield* Effect.all(
        [Effect.result(author(saveDraft(ref, text, file))), Effect.result(author(saveDraft(ref, text, 'remove')))],
        { concurrency: 'unbounded' },
      )
      expect(results.map((r) => r._tag).sort()).toEqual(['Failure', 'Success'])
      const current = yield* author(savedDraft(''))
      for (const result of results) {
        if (result._tag === 'Success') expect(current).toEqual(result.success)
        else expect(result.failure._tag).toBe('DraftConflict')
      }
    })
  })

  it.skipIf(!url)('lets one of a concurrent save and publish of one revision win, never both', async () => {
    const run = await scenario()
    await run(function* () {
      const { author } = yield* coverAuthors()
      const ref = yield* author(saveDraft(yield* author(savedDraft('')), text))
      const [saved, published] = yield* Effect.all(
        [
          Effect.result(author(saveDraft(ref, { ...text, body: 'later' }))),
          Effect.result(author(articles.create(text, ref))),
        ],
        { concurrency: 'unbounded' },
      )
      expect([saved._tag, published._tag].sort()).toEqual(['Failure', 'Success'])
      const failure = saved._tag === 'Failure' ? saved.failure : published._tag === 'Failure' ? published.failure : null
      expect(failure?._tag).toBe('DraftConflict')
      // The publication consumed the draft, or the save left the newer revision for the next publish.
      const current = yield* author(savedDraft(''))
      if (published._tag === 'Success') expect(current.draft).toBeNull()
      else expect(current).toEqual(saved._tag === 'Success' ? saved.success : null)
    })
  })

  it.skipIf(!url)('retires only displaced covers and sizes, including retries, discard and delete', async () => {
    const run = await scenario()
    await run(function* () {
      const { author, other, visitor } = yield* coverAuthors()
      const storage = yield* Storage
      const sql = yield* Db
      const key = (url: string) => `article-images/${url.split('/').pop()}`
      const bytes = (url: string) =>
        Effect.gen(function* () {
          const path = key(url)
          const size = yield* storage.serve(new Request('http://x/?w=32'), path)
          return [
            Option.isSome(yield* storage.get(path)),
            size.status,
            Option.isSome(yield* storage.get(`_sized/32/${path}.webp`)),
          ]
        })
      const present = [true, 200, true]
      const absent = [false, 404, false]
      const empty = yield* author(savedDraft(''))
      const first = yield* author(saveDraft(empty, text, file))
      const live = yield* author(articles.create(text, first))
      const control = yield* other(articles.create(text, yield* other(saveDraft(empty, text, file))))
      expect(yield* bytes(live.coverUrl!)).toEqual(present)
      const edit = yield* author(savedDraft(live.slug))
      const pending = yield* author(saveDraft(edit, text, file))
      const preview = (state: typeof pending) => (state.cover.action === 'replace' ? state.cover.previewUrl : '')
      expect(yield* bytes(preview(pending))).toEqual(present)
      const next = yield* author(saveDraft(pending, text, file))
      expect(yield* bytes(preview(pending))).toEqual(absent)
      expect((yield* Effect.flip(author(saveDraft(pending, text, file))))._tag).toBe('DraftConflict')
      expect((yield* Effect.flip(author(articles.update(live.slug, text, pending))))._tag).toBe('DraftConflict')
      expect((yield* Effect.flip(author(articles.update(live.slug, { title: '' }, next))))._tag).toBe('ValidationError')
      expect(yield* author(savedDraft(live.slug))).toEqual(next)
      expect(yield* bytes(live.coverUrl!)).toEqual(present)
      const replaced = yield* author(articles.update(live.slug, text, next))
      expect(yield* bytes(live.coverUrl!)).toEqual(absent)
      expect(yield* bytes(replaced.coverUrl!)).toEqual(present)
      const proposed = yield* author(saveDraft(edit, text, file))
      yield* author(saveDraft(proposed, undefined, 'discard')).pipe(
        Effect.provideService(Storage, { ...storage, delete: () => Effect.die('disk offline') }),
      )
      expect(yield* sql`SELECT * FROM retired_covers`).toHaveLength(1)
      const removal = yield* author(saveDraft(edit, text, 'remove'))
      expect(yield* bytes(preview(proposed))).toEqual(absent)
      expect(yield* bytes(replaced.coverUrl!)).toEqual(present)
      expect(yield* author(articles.update(live.slug, text, removal))).not.toHaveProperty('coverUrl')
      expect(yield* bytes(replaced.coverUrl!)).toEqual(absent)
      const again = yield* author(articles.update(live.slug, text, yield* author(saveDraft(edit, text, file))))
      const last = yield* author(saveDraft(edit, text, file))
      const moved = yield* author(articles.update(live.slug, { title: 'Moved' }))
      expect((yield* author(savedDraft(moved.slug))).cover).toEqual(last.cover)
      expect((yield* Effect.flip(author(saveDraft(last, text, file))))._tag).toBe('NotFound')
      yield* author(articles.delete(moved.slug))
      expect(yield* bytes(again.coverUrl!)).toEqual(absent)
      expect(yield* bytes(preview(last))).toEqual(absent)
      yield* author(articles.create(text))
      expect((yield* Effect.flip(author(saveDraft(edit, text, file))))._tag).toBe('DraftConflict')
      expect(yield* bytes((yield* visitor(articles.get(control.slug))).coverUrl!)).toEqual(present)
    })
  })

  it.skipIf(!url)(
    'keeps proposed covers private across direct requests and exports before and after anonymous revalidation',
    async () => {
      await scenario()
      httpDatabase = url!
      const origin = 'http://conduit.test'
      const app = start({
        bases: ['/de'],
        publicValues: { values: { PUBLIC_CONDUIT_URL: origin }, transfer: {} },
        pageCache: { cache: Cache, sessions: [SESSION], stale: 30, origin, prerenderLocales: { en: '', de: '/de' } },
        multipart: {
          'DraftsApi.replaceCover': { field: 'cover', read: (req) => asViewer(readCover(req)) },
        },
      })
      const get = (path: string, cookie = '') =>
        app.fetch(new Request(origin + path, { headers: cookie ? { cookie } : {} }))
      const rpc = (id: string, input: unknown, cookie = '') =>
        app.fetch(
          new Request(`${origin}/_sleek/fn/${id}`, {
            method: 'POST',
            headers: { origin, cookie },
            body: input instanceof FormData ? input : JSON.stringify(input),
          }),
        )
      const success = async (id: string, input: unknown, cookie: string) => {
        const response = await rpc(id, input, cookie)
        const result = await response.json()
        expect(result._tag, JSON.stringify(result)).toBe('Success')
        return result.value
      }
      const register = async (username: string) =>
        (await rpc('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })).headers
          .getSetCookie()[0]!
          .split(';')[0]!
      const writer = await register('writer')
      const reader = await register('reader')
      const png = (width: number, height: number, background: string) =>
        sharp({ create: { width, height, channels: 3, background } })
          .png()
          .toBuffer()
      const liveBytes = await png(liveDimensions.width, liveDimensions.height, 'blue')
      const newBytes = await png(317, 193, 'red')
      const replacementBytes = await png(521, 239, 'green')
      const upload = ({ target, articleId, revision }: Record<string, string>, bytes: Buffer | string = liveBytes) => {
        const data = new FormData()
        for (const [k, v] of Object.entries({ target, articleId, revision })) data.set(k, v!)
        data.set('cover', new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)]), 'file.png')
        return data
      }
      const check = async (live?: string, secret?: string) => {
        for (const session of ['', writer, reader]) {
          for (const path of ['/article/original', ...coverPaths, '/api/articles/original']) {
            const response = await get(path, session)
            expect(response.status, path).toBe(200)
            const body = await response.text()
            expect(body).not.toMatch(/draft-covers|article-images|previewUrl|cover_action|coverAction/)
            if (secret) expect(body).not.toContain(secret)
            if (session && !path.startsWith('/api'))
              expect(response.headers.get('cache-control')).toBe('private, no-store')
            if (path.startsWith('/api')) checkPublishedCover(JSON.parse(body).article, live)
            if (live) {
              expect(body, path).toContain(live)
              if (path.startsWith('/article')) {
                expect(body).toContain(`src="${live}?w=`)
                const image = body.match(/<picture>.*?(<img [^>]+>)/s)?.[1]
                expect(image).toContain(`width="${liveDimensions.width}"`)
                expect(image).toContain(`height="${liveDimensions.height}"`)
              }
            } else expect(body).not.toMatch(/\/covers\/|coverDimensions/)
          }
        }
      }
      const secrets: (string | Buffer)[] = [writer.split('=')[1]!, reader.split('=')[1]!, newBytes, replacementBytes]
      const matrix = async (choice: 'new' | 'replacement' | 'removal', state: EditorState, live?: string) => {
        expect(state.cover.action).toBe(choice === 'removal' ? 'remove' : 'replace')
        expect(state.target).toBe(choice === 'new' ? '' : 'original')
        expect(state.revision).toBeTruthy()
        secrets.push(state.revision)
        if (state.articleId) secrets.push(state.articleId)
        const id = state.cover.action === 'replace' ? state.cover.previewUrl.split('/').pop() : undefined
        if (state.cover.action === 'replace') {
          const preview = state.cover.previewUrl
          expect(preview).toMatch(/^\/draft-covers\/.+/)
          secrets.push(id!, preview)
          const original = Buffer.from(await (await get(preview, writer)).arrayBuffer())
          expect(original.equals(choice === 'new' ? newBytes : replacementBytes)).toBe(true)
          for (const suffix of ['?w=32', '?w=400&format=avif', '?w=400&format=webp']) {
            const response = await get(preview + suffix, writer)
            expect(response.status).toBe(200)
            expect(response.headers.get('cache-control')).toBe('private, no-store')
            secrets.push(Buffer.from(await response.arrayBuffer()))
            for (const session of ['', reader]) expect((await get(preview + suffix, session)).status).toBe(404)
          }
        }
        for (const phase of ['before', 'after']) {
          if (phase === 'after') {
            vi.setSystemTime(Date.now() + 95_000)
            await check(live, id)
            expect(await app.prerenderReport(origin)).toEqual(
              expect.arrayContaining(coverPaths.map((path) => ({ path, status: 'stored' }))),
            )
          }
          await check(live, id)
          const label = `${dialect} ${choice} ${phase} anonymous revalidation`
          expect(await success('DraftsApi.get', { target: state.target }, writer)).toEqual(state)
          await checkCoverExport(app, origin, label, secrets, live)
        }
      }
      try {
        vi.useFakeTimers({ toFake: ['Date'] })
        await success('ArticlesApi.create', text, writer)
        if (dialect === 'Postgres') {
          // A second connection must see the HTTP write, not just the test runner's migrations.
          const rows = await Effect.runPromise(
            Effect.flatMap(Db, (sql) => sql`SELECT slug FROM articles`).pipe(Effect.provide(database({ url: url! }))),
          )
          expect(rows).toEqual([{ slug: 'original' }])
        }
        await check()
        const fresh = await success('DraftsApi.get', { target: '' }, writer)
        const saved = await success(
          'DraftsApi.save',
          { ...fresh, draft: { ...text, title: 'private-new-cover-title' } },
          writer,
        )
        secrets.push('private-new-cover-title', 'private-replacement-title')
        const proposed = await success('DraftsApi.replaceCover', upload(saved, newBytes), writer)

        expect((await get(proposed.cover.previewUrl, writer)).status).toBe(200)
        for (const session of ['', reader]) expect((await get(proposed.cover.previewUrl, session)).status).toBe(404)
        await matrix('new', proposed)
        await success('DraftsApi.discard', proposed, writer)
        expect((await get(proposed.cover.previewUrl, writer)).status).toBe(404)
        let first = await success('DraftsApi.get', { target: 'original' }, writer)
        const staged = await success('DraftsApi.replaceCover', upload(first), writer)
        const live = (await success('ArticlesApi.update', { slug: 'original', article: text, editor: staged }, writer))
          .coverUrl
        expect(live).toMatch(/^\/covers\//)
        await check(live)
        for (const suffix of ['', '?w=32']) {
          const response = await get(live + suffix)
          expect(response.headers.get('cache-control')).toBe('no-store')
          expect(response.headers.get('content-type')).toBe(suffix ? 'image/webp' : 'image/png')
        }
        const pending = await success('DraftsApi.replaceCover', upload(first, replacementBytes), writer)
        const preview = pending.cover.previewUrl
        const id = preview.split('/').pop()
        for (const session of [writer, reader, ''])
          for (const suffix of ['', '?w=32']) {
            const response = await get(preview + suffix, session)
            expect(response.status).toBe(session === writer ? 200 : 404)
            expect(response.headers.get('cache-control')).toBe('private, no-store')
            for (const alias of [
              `/uploads/article-images/${id}`,
              `/uploads/article-images%2F${id}`,
              `/uploads/_sized/32/article-images/${id}.webp`,
              `/covers/${id}`,
            ])
              expect((await get(alias + suffix, session)).status).toBe(404)
          }
        for (const session of [reader, '']) {
          for (const [method, input] of [
            ['DraftsApi.save', { ...pending, draft: text }],
            ['DraftsApi.removeCover', pending],
            ['DraftsApi.keepCover', pending],
            ['DraftsApi.discard', pending],
            ['ArticlesApi.update', { slug: 'original', article: text, editor: pending }],
          ] as const) {
            expect((await (await rpc(method, input, session)).json()).error._tag).toBe(
              session ? 'Forbidden' : 'Unauthorized',
            )
          }
          const denied = await rpc('DraftsApi.replaceCover', upload(pending), session)
          if (session) expect((await denied.json()).error._tag).toBe('Forbidden')
          else expect(denied.status).toBe(401)
        }
        const kept = await success(
          'DraftsApi.save',
          { ...pending, draft: { ...text, title: 'private-replacement-title' } },
          writer,
        )
        expect(kept.cover).toEqual(pending.cover)
        expect(await (await get('/editor/original', writer)).text()).toContain(preview)
        await matrix('replacement', kept, live)
        const removal = await success('DraftsApi.removeCover', kept, writer)
        expect((await success('DraftsApi.get', first, writer)).cover.action).toBe('remove')
        expect(await (await get('/editor/original', writer)).text()).toContain('Cover will be removed')
        await matrix('removal', removal, live)
        const restored = await success('DraftsApi.keepCover', removal, writer)
        expect(restored.cover.action).toBe('keep')
        const replacement = await success('DraftsApi.replaceCover', upload(restored), writer)
        const invalid = await rpc('DraftsApi.replaceCover', upload(replacement, 'fake'), writer)
        expect(await invalid.json()).toMatchObject({ path: ['cover'], reason: 'wrong-type' })
        expect(await success('DraftsApi.get', first, writer)).toEqual(replacement)
        const updated = await success(
          'ArticlesApi.update',
          { slug: 'original', article: text, editor: replacement },
          writer,
        )
        await check(updated.coverUrl)
        const remove = await success('DraftsApi.removeCover', first, writer)
        await success('ArticlesApi.update', { slug: 'original', article: text, editor: remove }, writer)
        await check()
        for (const old of [live, preview, updated.coverUrl])
          for (const suffix of ['', '?w=32']) expect((await get(old + suffix, writer)).status).toBe(404)
        for (const method of ['REST', 'My articles']) {
          const draft = await success('DraftsApi.replaceCover', upload(first), writer)
          const article = await success(
            'ArticlesApi.update',
            { slug: 'original', article: text, editor: draft },
            writer,
          )
          const privateEdit = await success('DraftsApi.replaceCover', upload(first), writer)
          await check(article.coverUrl, privateEdit.cover.previewUrl.split('/').pop())
          if (method === 'REST') {
            const response = await app.fetch(
              new Request(`${origin}/api/articles/original`, {
                method: 'DELETE',
                headers: { authorization: `Token ${writer.slice(writer.indexOf('=') + 1)}` },
              }),
            )
            expect(response.status).toBe(204)
          } else await success('ArticlesApi.delete', { slug: 'original' }, writer)
          expect((await get('/api/articles/original')).status).toBe(404)
          for (const path of [article.coverUrl, privateEdit.cover.previewUrl])
            for (const suffix of ['', '?w=32']) expect((await get(path + suffix, writer)).status).toBe(404)
          for (const path of ['/', '/tag/travel', '/de/tag/travel'])
            expect(await (await get(path)).text()).not.toContain(article.coverUrl)
          if (method === 'REST') {
            await success('ArticlesApi.create', text, writer)
            first = await success('DraftsApi.get', { target: 'original' }, writer)
          }
        }
      } finally {
        vi.useRealTimers()
        httpDatabase = ':memory:'
      }
    },
    20000,
  )

  // Both pass the free check while the other hashes its password; the unique index refuses the second insert.
  it.skipIf(!url)(
    'writes once under concurrent favorites, follows and cover retirements, and counts every view',
    async () => {
      const run = await scenario()
      const seen: Array<string> = []
      const followed = listen(UserFollowed, (e) =>
        Effect.sync(() => void seen.push(`${e.followerId}->${e.followedId}`)),
      ).pipe(Layer.provideMerge(eventsLayer))
      await run(function* () {
        const ann = yield* userFactory.create({ username: 'ann' })
        const bob = yield* userFactory.create({ username: 'bob' })
        const { slug } = yield* actingAs(ann.token)(articleFactory.create({ title: 'Raced' }))
        const twice = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.all([effect, effect], { concurrency: 2 })
        const favorited = yield* twice(actingAs(bob.token)(articles.favorite(slug)))
        expect(favorited.map((a) => [a.favorited, a.favoritesCount])).toEqual([
          [true, 1],
          [true, 1],
        ])
        // The second and third follows are not new, so only the first publishes UserFollowed.
        yield* Effect.gen(function* () {
          yield* twice(actingAs(bob.token)(follow('ann')))
          expect((yield* actingAs(bob.token)(follow('ann'))).following).toBe(true)
        }).pipe(Effect.provide(followed))
        yield* twice(Effect.flatMap(Covers, (covers) => covers.retire(coverKey('raced'))))
        const { id } = yield* articles.at(slug)
        yield* Effect.all(
          Array.from({ length: 100 }, () => Effect.flatMap(Articles, (a) => a.recordView(id))),
          { concurrency: 'unbounded' },
        )
        expect(yield* (yield* FavoriteRepository).count()).toBe(1)
        expect(yield* (yield* FollowRepository).count()).toBe(1)
        expect(yield* (yield* CoverRepository).count({ coverKey: coverKey('raced') })).toBe(1)
        expect((yield* (yield* ArticleRepository).get({ id }))?.views).toBe(100)
        const annId = (yield* (yield* UserRepository).get({ username: 'ann' }))!.id

        // Autosaving one Saved draft keeps one row with the latest values.
        let ref: EditorState = yield* actingAs(ann.token)(savedDraft(''))
        for (const title of ['one', 'two', 'three'])
          ref = yield* actingAs(ann.token)(saveDraft(ref, { ...text, title }))
        const saved = yield* (yield* DraftRepository).filter({ authorId: annId })
        expect(saved.map((draft) => draft.title)).toEqual(['three'])
      })
      expect(seen).toHaveLength(1)
    },
  )

  it.skipIf(!url)('stores and links any number of tags, each once', async () => {
    const run = await scenario()
    await run(function* () {
      const ann = yield* userFactory.create({ username: 'ann' })
      const names = (n: number) => Array.from({ length: n }, (_, i) => `tag ${i}`)
      const write = (input: Partial<typeof text>) => actingAs(ann.token)(articles.create({ ...text, ...input }))
      expect((yield* write({ title: 'None', tagList: [] })).tagList).toEqual([])
      expect((yield* write({ title: 'One', tagList: ['solo'] })).tagList).toEqual(['solo'])
      yield* write({ title: 'Half', tagList: names(600) })
      const many = yield* write({ title: 'Many', tagList: names(1200) })
      expect(many.tagList).toHaveLength(1200)
      const tags = yield* TagRepository
      const links = yield* ArticleTagRepository
      const { id } = yield* articles.at(many.slug)
      expect(yield* tags.count({ name: { in: names(1200) } })).toBe(1200)
      expect(yield* links.count({ articleId: id })).toBe(1200)
      const fewer = yield* actingAs(ann.token)(articles.update(many.slug, { tagList: ['tag 1', 'new'] }))
      expect(fewer.tagList).toEqual(['new', 'tag 1'])
      expect(yield* links.count({ articleId: id })).toBe(2)
    })
  })

  it.skipIf(!url)('refuses the second of two concurrent registrations with one email as taken', async () => {
    const run = await scenario()
    const results = await run(
      Effect.all(
        ['one', 'two'].map((username) =>
          Effect.result(register({ username, email: 'same@x.io', password: 'secret1' })),
        ),
        { concurrency: 'unbounded' },
      ),
    )
    expect(results.map((r) => r._tag).sort()).toEqual(['Failure', 'Success'])
    const failure = results.find((r) => r._tag === 'Failure')!
    expect(failure.failure).toMatchObject({ _tag: 'ValidationError', errors: { email: ['has already been taken'] } })
  })

  it.skipIf(!url)('keeps comment ownership and follow status across account edits', async () => {
    const run = await scenario()
    await run(function* () {
      const { author, other, visitor } = yield* coverAuthors()
      const { slug } = yield* author(articles.create(text))
      const comment = yield* other(comments.add({ slug, comment: { body: "It's readable" } }))
      yield* author(follow('reader'))
      yield* other(updateUser({ username: 'Editor', bio: 'New bio', password: '' }))
      const [row] = yield* author(comments.list({ slug }))
      expect(row).toEqual({
        ...comment,
        author: { username: 'Editor', bio: 'New bio', image: null, following: true },
      })
      yield* author(unfollow('editor'))
      expect(yield* author(comments.list({ slug }))).toEqual(yield* visitor(comments.list({ slug })))
      const target = { slug, id: comment.id }
      expect((yield* Effect.flip(author(comments.delete(target))))._tag).toBe('Forbidden')
      yield* other(comments.delete(target))
      expect(yield* visitor(comments.list({ slug }))).toEqual([])
    })
  })

  it.skipIf(!url)('creates and reads a tagged article, favorited, followed and commented', async () => {
    const run = testRunner(testAppOn(url!))
    if (dialect === 'Postgres') await run(dropAllTables)
    const result = await run(function* () {
      const ann = yield* userFactory.create({ username: 'Ann' })
      const bob = yield* userFactory.create({ username: 'bob' })
      // Logins and profile lookups ignore case in both dialects.
      yield* login({ email: ann.email.toUpperCase(), password: 'password' })
      yield* actingAs(bob.token)(follow('ANN'))
      const first = yield* actingAs(ann.token)(articleFactory.create({ title: 'Same', tagList: ['b', 'a'] }))
      const second = yield* actingAs(ann.token)(articleFactory.create({ title: 'Same', tagList: [] }))
      yield* actingAs(bob.token)(articles.favorite(first.slug))
      yield* actingAs(bob.token)(comments.add({ slug: first.slug, comment: { body: 'Nice' } }))
      const tagged = yield* actingAs(bob.token)(articles.list({ tag: 'a' }))
      return {
        slugs: [first.slug, second.slug],
        tagged: tagged.articles.map((a) => [a.slug, a.tagList, a.favorited, a.favoritesCount, a.author.following]),
        count: tagged.articlesCount,
        untagged: (yield* actingAs(undefined)(articles.get(second.slug))).tagList,
        comments: (yield* actingAs(bob.token)(comments.list({ slug: first.slug }))).map((c) => [
          c.body,
          c.author.following,
        ]),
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
    })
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
