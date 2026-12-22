import { authSecret } from '@sleekstack/auth'
import { UnsupportedMediaType } from '@sleekstack/start'
import { Effect, Layer, Schema } from 'effect'
import { describe, expect, it, vi } from 'vitest'
import userRepository from '../modules/identity/services/user-repository.layer'
import { DbLive } from '../modules/shared/services/db'
import { wrap } from '../app/api/_defaults'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

/** `method path` on the REST facade, with a JSON (or raw string) body and `token` when given. */
const api = async (method: string, path: string, options: { body?: unknown; token?: string; auth?: string } = {}) => {
  const auth = options.auth ?? (options.token && `Token ${options.token}`)
  const response = await app.fetch(
    new Request(`http://conduit.test/api/${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(auth && { authorization: auth }) },
      body:
        options.body === undefined
          ? undefined
          : typeof options.body === 'string'
            ? options.body
            : JSON.stringify(options.body),
    }),
  )
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : undefined }
}

const register = async (name: string) => {
  const { body } = await api('POST', 'users', {
    body: { user: { username: name, email: `${name}@x.io`, password: 'secret1' } },
  })
  return body.user.token as string
}

const ISO = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
const profileOf = (username: string, following = false) => ({ username, bio: null, image: null, following })
const articleShape = (slug: string, author: string) => ({
  slug,
  title: expect.any(String),
  description: expect.any(String),
  body: expect.any(String),
  tagList: expect.any(Array),
  createdAt: ISO,
  updatedAt: ISO,
  favorited: false,
  favoritesCount: 0,
  author: profileOf(author),
})

const references = async () => {
  const { body: doc } = await api('GET', 'openapi.json')
  const html = await (await app.fetch(new Request('http://conduit.test/api/docs'))).text()
  expect(html).not.toMatch(/<script\b/i)
  const section = (method: string) =>
    html.split(`<code>${method} /api/articles/{slug}</code>`)[1]!.split('</section>')[0]!
  return { doc, operations: doc.paths['/api/articles/{slug}'], section, html }
}

const checkLocalRefs = (doc: unknown) => {
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    for (const [key, value] of Object.entries(node)) {
      if (key !== '$ref') {
        visit(value)
        continue
      }
      if (typeof value !== 'string' || !value.startsWith('#/')) throw new Error(`Not a local pointer: ${value}`)
      let target = doc
      for (const token of decodeURIComponent(value.slice(2)).split('/')) {
        const name = token.replaceAll('~1', '/').replaceAll('~0', '~')
        if (!target || typeof target !== 'object' || !Object.hasOwn(target, name))
          throw new Error(`Unresolved $ref: ${value}`)
        target = (target as Record<string, unknown>)[name]
      }
      expect(target, value).not.toBeNull()
    }
  }
  visit(doc)
}

it('orders the article list by a declared field only, and lists its filters in the OpenAPI document', async () => {
  const token = await register('orderer')
  for (const title of ['First', 'Second'])
    await api('POST', 'articles', { token, body: { article: { title, description: 'd', body: 'b' } } })
  const slugs = async (query: string) =>
    (await api('GET', `articles?author=orderer${query}`)).body.articles.map((a: { slug: string }) => a.slug)
  expect(await slugs('')).toEqual(['second', 'first'])
  expect(await slugs('&ordering=createdAt')).toEqual(['first', 'second'])
  expect(await slugs('&ordering=-createdAt')).toEqual(['second', 'first'])
  const refused = await api('GET', 'articles?ordering=title')
  expect(refused).toMatchObject({ status: 422, body: { errors: { ordering: ['must be createdAt or -createdAt'] } } })
  const { body: doc } = await api('GET', 'openapi.json')
  const names = doc.paths['/api/articles'].get.parameters.map((p: { name: string; in: string }) => `${p.in}:${p.name}`)
  expect(names).toEqual(
    expect.arrayContaining([
      'query:tag',
      'query:author',
      'query:favorited',
      'query:since',
      'query:until',
      'query:ordering',
    ]),
  )
  expect(names.join()).not.toContain('orderBy')
})

it('marks the operations that need a token in the OpenAPI document and its reader', async () => {
  const { body: doc } = await api('GET', 'openapi.json')
  expect(doc.components.securitySchemes.Token).toMatchObject({ type: 'apiKey', in: 'header', name: 'Authorization' })
  expect(doc.paths['/api/articles'].post.security).toEqual([{ Token: [] }])
  expect(doc.paths['/api/user'].get.security).toEqual([{ Token: [] }])
  expect(doc.paths['/api/articles'].get.security).toBeUndefined()
  expect(doc.paths['/api/tags'].get.security).toBeUndefined()
  const html = await (await app.fetch(new Request('http://conduit.test/api/docs'))).text()
  expect(html.split('<code>POST /api/articles</code>')[1]!.split('</section>')[0]).toContain('Needs Token.')
})

it('serves favoriting as an action of the articles Action Set, and PATCH as a partial update', async () => {
  const token = await register('patcher')
  await api('POST', 'articles', { token, body: { article: { title: 'Patch me', description: 'd', body: 'b' } } })
  const patched = await api('PATCH', 'articles/patch-me', { token, body: { article: { body: 'changed' } } })
  expect(patched).toMatchObject({
    status: 200,
    body: { article: { slug: 'patch-me', description: 'd', body: 'changed' } },
  })
  const favorited = await api('POST', 'articles/patch-me/favorite', { token })
  expect(favorited).toMatchObject({ status: 200, body: { article: { favorited: true, favoritesCount: 1 } } })
  const { body: doc } = await api('GET', 'openapi.json')
  expect(doc.paths['/api/articles/{slug}/favorite'].post.summary).toBe('The viewer favorites the article at `slug`.')
  expect(doc.paths['/api/articles/{slug}/favorite'].delete.summary).toBe(
    'The viewer unfavorites the article at `slug`.',
  )
  expect(doc.paths['/api/articles/{slug}']).toHaveProperty('patch')
})

it('sends a request from the reader, with or without a token', async () => {
  const token = await register('sender')
  const send = async (fields: Record<string, string>) => {
    const res = await app.fetch(
      new Request('http://conduit.test/api/docs', {
        method: 'POST',
        headers: { origin: 'http://conduit.test', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields),
      }),
    )
    const html = await res.text()
    return html.split(`<code>${fields.operation}</code>`)[1]!.split('</section>')[0]!
  }
  expect(await send({ operation: 'GET /api/user', token: `Token ${token}` })).toContain('<h3>Answered 200</h3>')
  expect(await send({ operation: 'GET /api/user', token: `Token ${token}` })).toContain(
    '&quot;username&quot;:&quot;sender&quot;',
  )
  expect(await send({ operation: 'GET /api/user' })).toContain('<h3>Answered 401</h3>')
  const created = await send({
    operation: 'POST /api/articles',
    token: `Token ${token}`,
    body: JSON.stringify({ article: { title: 'Sent from the docs', description: 'd', body: 'b' } }),
  })
  expect(created).toContain('<h3>Answered 201</h3>')
  expect((await api('GET', 'articles/sent-from-the-docs')).status).toBe(200)
})

it('resolves every local $ref in the Conduit OpenAPI document', async () => {
  const { status, body: doc } = await api('GET', 'openapi.json')
  expect(status).toBe(200)
  expect(doc.openapi).toBe('3.1.0')
  expect(doc.paths).toHaveProperty(['/api/articles/{slug}', 'get', 'responses', '200'])
  checkLocalRefs(doc)
})

// Conduit can inline every Schema, so exercise the pointer check with a nested alternative too.
it('detects a broken local pointer inside a shared response schema', () => {
  const ref = '#/components/schemas/A~1B~0C'
  const response = { anyOf: [{ type: 'string' }, { $ref: ref }] }
  checkLocalRefs({ components: { schemas: { response, 'A/B~C': { type: 'object' } } } })
  expect(() => checkLocalRefs({ components: { schemas: { response } } })).toThrow(`Unresolved $ref: ${ref}`)
})

it('describes each article operation and the live article in both references', async () => {
  const token = await register('reader')
  await api('POST', 'articles', { token, body: { article: { title: 'Read me', description: 'd', body: 'b' } } })
  const read = await api('GET', 'articles/read-me')
  expect(read.status).toBe(200)
  expect(read.body).toEqual({ article: articleShape('read-me', 'reader') })
  const { doc, operations, section, html } = await references()
  for (const [verb, summary] of Object.entries({
    GET: 'The article at `slug` as the viewer sees it.',
    PUT: "Updates the viewer's own article; a new title gives a new slug, carried in the answer.",
    DELETE: "Deletes the viewer's own article: 204.",
  })) {
    expect(operations[verb.toLowerCase()].summary).toBe(summary)
    expect(section(verb)).toContain(summary)
  }
  const resolve = (schema: any) => (schema.$ref ? doc.components.schemas[schema.$ref.split('/').pop()] : schema)
  const answer = operations.get.responses[200].content['application/json'].schema
  const article = resolve(resolve(answer).properties.article)
  expect(article.properties.slug).toMatchObject({ type: 'string' })
  for (const key of Object.keys(read.body.article)) {
    expect(article.properties).toHaveProperty(key)
    expect(html).toContain(`&quot;${key}&quot;`)
  }
})

it('matches missing reads and refused edits to public responses without changing the article', async () => {
  const token = await register('writer')
  const other = await register('visitor')
  const created = await api('POST', 'articles', {
    token,
    body: { article: { title: 'Keep', description: 'd', body: 'b' } },
  })
  const { operations, section, html, doc } = await references()
  expect(JSON.stringify(doc) + html).not.toMatch(/errors\.ts#|_tag|ValidationError/)
  for (const [verb, statuses] of Object.entries({
    GET: [200, 404],
    PUT: [200, 401, 403, 404, 422],
    DELETE: [200, 401, 403, 404],
  })) {
    const responses = operations[verb.toLowerCase()].responses
    expect(Object.keys(responses).map(Number)).toEqual(statuses)
    expect([...section(verb).matchAll(/<h3>(\d+)<\/h3>/g)].map((m) => Number(m[1]))).toEqual(statuses)
    for (const status of statuses) {
      const response = responses[status]
      expect(section(verb)).toContain(response.description)
      if (response.content)
        expect(section(verb)).toContain(
          JSON.stringify(response.content['application/json'].schema, null, 2).replaceAll('"', '&quot;'),
        )
    }
  }
  expect(section('GET')).toContain(
    '<h3>404</h3><p>errors maps the missing resource to not found, for example article. Stop the lookup.</p>',
  )
  // Every Controller documents its declared errors, not only the article's.
  expect(Object.keys(doc.paths['/api/profiles/{username}'].get.responses)).toContain('404')
  expect(section('PUT')).toContain(
    '<h3>422</h3><p>errors maps field names to message lists. Correct the named field, for example title, and retry.</p>',
  )
  const body = { article: { title: 'Changed' } }
  const missing = { status: 404, body: { errors: { article: ['not found'] } } }
  expect(await api('GET', 'articles/absent')).toEqual(missing)
  expect(await api('PUT', 'articles/absent', { token, body })).toEqual(missing)
  expect(await api('GET', 'articles/absent')).toEqual(missing)
  expect(await api('PUT', 'articles/keep', { token, body: { article: { title: '' } } })).toEqual({
    status: 422,
    body: { errors: { title: ["can't be blank"] } },
  })
  expect(await api('PUT', 'articles/keep', { body })).toEqual({
    status: 401,
    body: { errors: { token: ['is missing'] } },
  })
  expect(await api('PUT', 'articles/keep', { token: other, body })).toEqual({
    status: 403,
    body: { errors: { article: ['is not yours'] } },
  })
  expect(await api('GET', 'articles/keep')).toEqual({ status: 200, body: created.body })
  expect(await api('GET', 'articles/changed')).toEqual(missing)
  const fields = (method: string, status: number) =>
    operations[method].responses[status].content['application/json'].schema.properties.errors
  const messages = { type: 'array', items: { type: 'string' } }
  for (const method of ['get', 'put', 'delete'])
    expect(fields(method, 404)).toMatchObject({ additionalProperties: messages })
  for (const method of ['put', 'delete']) {
    expect(fields(method, 401)).toMatchObject({ required: ['token'], properties: { token: messages } })
    expect(fields(method, 403)).toMatchObject({ additionalProperties: messages })
  }
  expect(fields('put', 422)).toMatchObject({ additionalProperties: messages })
})

describe('users and profiles', () => {
  it('register 201, login, current user and update carry the user envelope with the token', async () => {
    const registered = await api('POST', 'users', {
      body: { user: { username: 'ann', email: 'ann@x.io', password: 'secret1' } },
    })
    expect(registered).toEqual({
      status: 201,
      body: { user: { email: 'ann@x.io', token: expect.any(String), username: 'ann', bio: null, image: null } },
    })
    const login = await api('POST', 'users/login', { body: { user: { email: 'ann@x.io', password: 'secret1' } } })
    expect(login.status).toBe(200)
    const token = login.body.user.token
    expect(await api('GET', 'user', { token })).toEqual({ status: 200, body: { user: { ...login.body.user, token } } })
    expect(await api('PUT', 'user', { token, body: { user: { bio: 'hi' } } })).toMatchObject({
      status: 200,
      body: { user: { username: 'ann', bio: 'hi', token } },
    })
  })

  it('maps service errors: blank or taken fields 422, wrong login 403, no token 401', async () => {
    expect(await api('POST', 'users', { body: { user: { username: '', email: 'b@x.io', password: 'p' } } })).toEqual({
      status: 422,
      body: { errors: { username: ["can't be blank"] } },
    })
    await register('bob')
    expect(
      await api('POST', 'users', { body: { user: { username: 'BOB', email: 'other@x.io', password: 'p' } } }),
    ).toEqual({ status: 422, body: { errors: { username: ['has already been taken'] } } })
    expect(await api('POST', 'users/login', { body: { user: { email: 'bob@x.io', password: 'nope' } } })).toEqual({
      status: 403,
      body: { errors: { 'email or password': ['is invalid'] } },
    })
    expect(await api('GET', 'user')).toEqual({ status: 401, body: { errors: { token: ['is missing'] } } })
  })

  it('profiles: anonymous read, follow/unfollow as the viewer, unknown 404, self-follow 422', async () => {
    const cat = await register('cat')
    await register('dan')
    expect(await api('GET', 'profiles/dan')).toEqual({ status: 200, body: { profile: profileOf('dan') } })
    expect(await api('POST', 'profiles/dan/follow', { token: cat })).toEqual({
      status: 200,
      body: { profile: profileOf('dan', true) },
    })
    expect((await api('GET', 'profiles/dan', { token: cat })).body.profile.following).toBe(true)
    expect(await api('DELETE', 'profiles/dan/follow', { token: cat })).toEqual({
      status: 200,
      body: { profile: profileOf('dan') },
    })
    expect(await api('GET', 'profiles/nobody')).toEqual({ status: 404, body: { errors: { profile: ['not found'] } } })
    expect((await api('POST', 'profiles/cat/follow', { token: cat })).status).toBe(422)
  })
})

describe('articles, favorites, comments and tags', () => {
  it('article CRUD, list and feed envelopes', async () => {
    const eve = await register('eve')
    const fay = await register('fay')
    const created = await api('POST', 'articles', {
      token: eve,
      body: { article: { title: 'Hello World', description: 'd', body: 'b', tagList: ['b', 'a'] } },
    })
    expect(created).toEqual({
      status: 201,
      body: { article: { ...articleShape('hello-world', 'eve'), tagList: ['a', 'b'] } },
    })
    expect(await api('GET', 'articles/hello-world')).toEqual({
      status: 200,
      body: { article: created.body.article },
    })
    expect(await api('GET', 'articles?author=eve&limit=1')).toEqual({
      status: 200,
      body: { articles: [created.body.article], articlesCount: 1 },
    })
    await api('POST', 'profiles/eve/follow', { token: fay })
    expect(await api('GET', 'articles/feed', { token: fay })).toMatchObject({ status: 200, body: { articlesCount: 1 } })

    // A new title gives a new slug, carried in the response.
    expect(
      await api('PUT', 'articles/hello-world', { token: eve, body: { article: { title: 'Bye World' } } }),
    ).toMatchObject({ status: 200, body: { article: { slug: 'bye-world', title: 'Bye World', body: 'b' } } })
    expect(await api('PUT', 'articles/bye-world', { token: fay, body: { article: { body: 'x' } } })).toEqual({
      status: 403,
      body: { errors: { article: ['is not yours'] } },
    })
    expect(await api('DELETE', 'articles/bye-world', { token: eve })).toEqual({ status: 204, body: undefined })
    expect(await api('GET', 'articles/bye-world')).toEqual({
      status: 404,
      body: { errors: { article: ['not found'] } },
    })
  })

  it('favorite/unfavorite, comments and tags', async () => {
    const gus = await register('gus')
    await api('POST', 'articles', {
      token: gus,
      body: { article: { title: 'Fav', description: 'd', body: 'b', tagList: ['t'] } },
    })
    expect(await api('POST', 'articles/fav/favorite', { token: gus })).toMatchObject({
      status: 200,
      body: { article: { favorited: true, favoritesCount: 1 } },
    })
    expect(await api('DELETE', 'articles/fav/favorite', { token: gus })).toMatchObject({
      status: 200,
      body: { article: { favorited: false, favoritesCount: 0 } },
    })

    const added = await api('POST', 'articles/fav/comments', { token: gus, body: { comment: { body: 'hi' } } })
    expect(added).toEqual({
      status: 201,
      body: {
        comment: { id: expect.any(Number), createdAt: ISO, updatedAt: ISO, body: 'hi', author: profileOf('gus') },
      },
    })
    expect(await api('GET', 'articles/fav/comments')).toEqual({ status: 200, body: { comments: [added.body.comment] } })
    expect(await api('DELETE', `articles/fav/comments/${added.body.comment.id}`, { token: gus })).toEqual({
      status: 204,
      body: undefined,
    })
    expect(await api('GET', 'articles/fav/comments')).toEqual({ status: 200, body: { comments: [] } })
    expect(await api('GET', 'tags')).toMatchObject({ status: 200, body: { tags: expect.arrayContaining(['t']) } })
  })

  it('an article titled Feed stays reachable: `feed` is the feed route, never a slug', async () => {
    const hal = await register('hal')
    const created = await api('POST', 'articles', {
      token: hal,
      body: { article: { title: 'Feed', description: 'd', body: 'b' } },
    })
    expect(created.body.article.slug).toBe('feed-2')
    expect(await api('GET', `articles/${created.body.article.slug}`)).toMatchObject({
      status: 200,
      body: { article: { title: 'Feed' } },
    })
  })

  it('non-numeric paging is 422', async () => {
    expect(await api('GET', 'articles?limit=abc')).toEqual({
      status: 422,
      body: { errors: { limit: ['must be a number'] } },
    })
  })

  it('since and until filter by published day; a day that does not exist is 422', async () => {
    const all = (await api('GET', 'articles?limit=1')).body.articlesCount
    expect((await api('GET', 'articles?until=1999-12-31')).body.articlesCount).toBe(0)
    expect((await api('GET', 'articles?since=1999-12-31&limit=1')).body.articlesCount).toBe(all)
    expect(await api('GET', 'articles?since=2026-02-30')).toEqual({
      status: 422,
      body: { errors: { since: ['must be a day, YYYY-MM-DD'] } },
    })
  })
})

describe('auth and request errors', () => {
  it('a bad or non-Token Authorization is 401 on every route, optional-auth ones included', async () => {
    for (const path of ['tags', 'articles', 'profiles/ann', 'articles/feed', 'user'])
      for (const auth of ['Token bad.token.here', 'Bearer whatever'])
        expect(await api('GET', path, { auth })).toEqual({ status: 401, body: { errors: { token: ['is invalid'] } } })
  })

  it('anonymous is allowed on optional-auth routes and 401 on required ones', async () => {
    for (const path of ['tags', 'articles', 'profiles/ann']) expect((await api('GET', path)).status).toBe(200)
    for (const [method, path] of [
      ['GET', 'articles/feed'],
      ['POST', 'articles'],
      ['POST', 'profiles/ann/follow'],
    ] as const)
      expect(
        await api(
          method,
          path,
          method === 'POST' ? { body: { article: { title: 't', description: 'd', body: 'b' } } } : {},
        ),
      ).toEqual({
        status: 401,
        body: { errors: { token: ['is missing'] } },
      })
  })

  it('malformed JSON and a missing envelope key are 422', async () => {
    expect(await api('POST', 'users/login', { body: '{not json' })).toEqual({
      status: 422,
      body: { errors: { body: ['is not valid JSON'] } },
    })
    expect(await api('POST', 'users/login', { body: { email: 'a@x.io', password: 'p' } })).toEqual({
      status: 422,
      body: { errors: { user: ['Missing key'] } },
    })
  })

  it('a body over 1 MiB is 413, by its declared length or by the bytes streamed; one just under is read', async () => {
    const TOO_LARGE = { status: 413, body: { errors: { body: ['is too large'] } } }
    const login = (email: string) => ({ user: { email, password: 'p' } })
    const big = JSON.stringify(login('x'.repeat(1024 * 1024)))
    expect(await api('POST', 'users/login', { body: big })).toEqual(TOO_LARGE)
    const declared = await app.fetch(
      new Request('http://conduit.test/api/users/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': String(2 * 1024 * 1024) },
        body: '{}',
      }),
    )
    expect([declared.status, await declared.json()]).toEqual([413, TOO_LARGE.body])
    const streamed = await app.fetch(
      new Request('http://conduit.test/api/users/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: new Blob([big]).stream(),
        duplex: 'half',
      } as RequestInit),
    )
    expect([streamed.status, await streamed.json()]).toEqual([413, TOO_LARGE.body])
    const under = JSON.stringify(login('x'.repeat(1024 * 1024 - 100)))
    expect((await api('POST', 'users/login', { body: under })).status).toBe(403)
  })

  it('an unknown route or method under /api/ is 404; other paths pass on', async () => {
    for (const [method, path] of [
      ['GET', 'nope'],
      ['DELETE', 'user'],
      ['GET', 'articles/%E0%A4%A/comments'],
    ] as const)
      expect(await api(method, path)).toEqual({ status: 404, body: { errors: { body: ['not found'] } } })
    expect((await app.fetch(new Request('http://conduit.test/'))).headers.get('content-type')).toMatch(/text\/html/)
  })

  it('/api/ itself is 404', async () => {
    expect(await api('GET', '')).toEqual({ status: 404, body: { errors: { body: ['not found'] } } })
  })

  // An intended difference from the route table: routing runs inside the directory `wrap`, which resolves the viewer
  // first, so a bad token is 401 before an unknown route, method or escape is 404.
  it('a bad token is 401 on an unknown route, method or escape too', async () => {
    for (const [method, path] of [
      ['GET', ''],
      ['GET', 'nope'],
      ['DELETE', 'user'],
      ['GET', 'articles/%E0%A4%A/comments'],
    ] as const)
      expect(await api(method, path, { auth: 'Token bad.token.here' })).toEqual({
        status: 401,
        body: { errors: { token: ['is invalid'] } },
      })
  })

  it('a body without application/json is 415', async () => {
    const response = await app.fetch(
      new Request('http://conduit.test/api/users/login', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ user: { email: 'a@x.io', password: 'p' } }),
      }),
    )
    expect([response.status, await response.json()]).toEqual([415, { errors: { body: ['must be application/json'] } }])
  })

  it('a non-numeric comment id is the JSON 404', async () => {
    expect(await api('DELETE', 'articles/any/comments/abc')).toEqual({
      status: 404,
      body: { errors: { body: ['not found'] } },
    })
  })

  // Intended differences from the route table: Controllers ignore a trailing slash, and a path with an empty segment
  // matches no Controller, so it reaches the page router.
  it('/api/articles/ answers like /api/articles; /api//x reaches the pages', async () => {
    expect(await api('GET', 'articles/')).toEqual(await api('GET', 'articles'))
    const empty = await app.fetch(new Request('http://conduit.test/api//x'))
    expect(empty.headers.get('content-type')).toMatch(/text\/html/)
  })

  it('the directory wrap answers a body without application/json 415, a failed decode 404 (params) or 422', async () => {
    const answer = async (error: UnsupportedMediaType | Schema.SchemaError) => {
      const request = new Request('http://conduit.test/api/x', { method: 'POST' })
      const response = await Effect.runPromise(
        wrap(Effect.fail(error), request).pipe(
          Effect.provide(Layer.merge(Layer.provideMerge(userRepository, DbLive(':memory:')), authSecret())),
        ),
      )
      return { status: response.status, body: await response.json() }
    }
    // The decode failure the HTTP face gives: issue paths start at the input part.
    const decodeError = <A, I>(schema: Schema.Codec<A, I>, input: unknown) =>
      Effect.runSync(Effect.flip(Schema.decodeUnknownEffect(schema)(input)))
    expect(await answer(new UnsupportedMediaType())).toEqual({
      status: 415,
      body: { errors: { body: ['must be application/json'] } },
    })
    const Params = Schema.Struct({ params: Schema.Struct({ id: Schema.FiniteFromString }) })
    const Body = Schema.Struct({ body: Schema.Struct({ user: Schema.Struct({ email: Schema.String }) }) })
    expect(await answer(decodeError(Params, { params: { id: 'x' } }))).toEqual({
      status: 404,
      body: { errors: { body: ['not found'] } },
    })
    expect(await answer(decodeError(Body, { body: { user: {} } }))).toEqual({
      status: 422,
      body: { errors: { 'user.email': ['Missing key'] } },
    })
  })
})

describe('rate limits', () => {
  const login = (email: string, address?: string) =>
    app.fetch(
      new Request('http://conduit.test/api/users/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(address && { 'x-forwarded-for': address }) },
        body: JSON.stringify({ user: { email, password: 'wrong' } }),
      }),
    )

  it('a sixth login for one email in a minute is 429 with Retry-After', async () => {
    const statuses = []
    for (let i = 0; i < 6; i++) statuses.push((await login('limited@x.io')).status)
    const blocked = await login('limited@x.io')
    expect(statuses).toEqual([403, 403, 403, 403, 403, 429])
    expect([blocked.headers.get('retry-after'), await blocked.json()]).toEqual([
      expect.stringMatching(/^\d+$/),
      { errors: { body: ['too many attempts: try again later'] } },
    ])
  })

  it('one address gets 20 logins a minute across emails; another address is not affected', async () => {
    const statuses = []
    for (let i = 0; i < 21; i++) statuses.push((await login(`spray${i}@x.io`, '6.6.6.6, 10.0.0.9')).status)
    expect(statuses.slice(19)).toEqual([403, 429])
    expect((await login('spray0@x.io', '10.0.0.10')).status).toBe(403)
  })
})
