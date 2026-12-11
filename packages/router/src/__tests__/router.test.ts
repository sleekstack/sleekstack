import { Effect, Option } from 'effect'
import { describe, expect, it } from 'vitest'
import { el, renderToString } from '@sleekstack/ui'
import { fill, match, revalidateOf, Route, routeLayer, router, routes, staticPaths } from '../index'
import { type Params as Params_, Route as Route_, type RouteTable as RouteTable_ } from '../index'

// The matched route's params, typed from `table[name]`.
const params = <T extends RouteTable_, K extends keyof T & string>(_table: T, _name: K) =>
  Effect.map(Route_, (m) => m.params as Params_<T[K]>)

const table = routes({
  home: '/',
  cafe: '/café',
  file: '/item:format',
  proto: '/p/:__proto__',
  user: '/users/:id',
  post: '/users/:id/posts/:post',
  optional: '/u/:id?',
  files: '/files/*path',
  midOptional: '/m/:x?/y',
  midSplat: '/s/*x/y',
  docs: '/docs/*slug?',
})

describe('match', () => {
  it.each([
    ['/', 'home', {}],
    ['/users/a%20b', 'user', { id: 'a b' }],
    ['/users/1/posts/2/', 'post', { id: '1', post: '2' }],
    ['/caf%C3%A9', 'cafe', {}],
    ['/item:format', 'file', {}],
    ['/u/7', 'optional', { id: '7' }],
    ['/files/a', 'files', { path: 'a' }],
    ['/files/a/b%20c/d/', 'files', { path: 'a/b c/d' }],
    ['/files/a%2Fb', 'files', { path: 'a/b' }],
    ['/docs/a/b', 'docs', { slug: 'a/b' }],
  ])('%s matches %s', (pathname, name, ps) => {
    expect(Option.getOrThrow(match(table, pathname))).toMatchObject({ name, params: ps, pathname })
  })

  it.each([
    '/users/1/x',
    '/users/%',
    '/users/%ZZ',
    '/users//7',
    '/users/',
    '/u/7/8',
    '/u//',
    '/files',
    '/files/',
    '/files/a//b',
    '/files/a/%ZZ',
    '/m/1/y',
    '/s/*x/y',
  ])('%s matches no route', (pathname) => {
    expect(Option.isNone(match(table, pathname))).toBe(true)
  })

  it.each(['/docs', '/docs/'])('%s matches the optional splat with no param', (pathname) => {
    const m = Option.getOrThrow(match(table, pathname))
    expect([m.name, 'slug' in m.params]).toEqual(['docs', false])
  })

  it.each(['/u', '/u/'])('%s matches the optional route with no param', (pathname) => {
    const m = Option.getOrThrow(match(table, pathname))
    expect(m.name).toBe('optional')
    expect('id' in m.params).toBe(false)
  })

  it('a reserved name is an own param', () => {
    expect(Object.getOwnPropertyDescriptor(Option.getOrThrow(match(table, '/p/x')).params, '__proto__')?.value).toBe(
      'x',
    )
  })
})

describe('Route layer', () => {
  it('the page reads the matched route as a service', async () => {
    const page = Effect.gen(function* () {
      const route = yield* Route
      const { id } = yield* params(table, 'user')
      return el('p', {}, `${route.name}:${id}`)
    })
    const m = Option.getOrThrow(match(table, '/users/7'))
    expect(await renderToString(page, { layer: routeLayer(m) })).toContain('<p>user:7</p>')
  })
})

describe('shared pages', () => {
  const shared = router({
    table: routes({ home: '/', tag: '/tag/:tag', docs: '/docs/*slug?', plain: '/plain' }),
    pages: {
      home: { revalidate: 60, render: () => Effect.succeed(el('p', {}, 'home')) },
      tag: { staticParams: Effect.succeed([{ tag: 'a b' }]), render: () => Effect.succeed(el('p', {}, 'tag')) },
      docs: {
        load: async () => ({
          revalidate: 5,
          staticParams: Effect.succeed<ReadonlyArray<Record<string, string>>>([{ slug: 'x/y' }, {}]),
          render: () => Effect.succeed(el('p', {}, 'docs')),
        }),
      },
      plain: { render: () => Effect.succeed(el('p', {}, 'plain')) },
    },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  })

  it("revalidateOf is a page's revalidate; false with only staticParams; undefined otherwise", async () => {
    const of = (path: string) => Effect.runPromise(revalidateOf(shared, path))
    expect([await of('/'), await of('/tag/x'), await of('/docs/z'), await of('/plain'), await of('/nope')]).toEqual([
      60,
      false,
      5,
      undefined,
      undefined,
    ])
  })

  it('staticPaths fills each page pattern with its staticParams, lazy pages loaded', async () => {
    expect(await Effect.runPromise(staticPaths(shared))).toEqual(['/tag/a%20b', '/docs/x/y', '/docs/'])
    expect(fill('/u/:id?', {})).toBe('/u/')
  })
})
