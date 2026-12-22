import { Cache } from '@sleekstack/cache'
import { start } from '@sleekstack/start'
import { Effect } from 'effect'
import { expect, type Mock, vi } from 'vitest'
import type { EditorState } from '../modules/articles'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
  process.env.SLEEK_JOBS_WORKER = 'false'
})
const { SESSION } = await import('../server')
export const origin = 'http://conduit.test'
export const text = (title: string) => ({
  title,
  description: `${title}Summary`,
  body: `**${title}Body**`,
  tagList: ['travel'],
})

export async function previewFixture() {
  const shared: Mock<() => void> = vi.fn()
  const app = start({
    bases: ['/de'],
    publicValues: { values: { PUBLIC_CONDUIT_URL: origin }, transfer: {} },
    pageCache: {
      cache: Effect.tap(Cache, () => Effect.sync(shared)),
      sessions: [SESSION],
      stale: 30,
      origin,
      prerenderLocales: { en: '', de: '/de' },
    },
  })
  const call = async (id: string, input: unknown, cookie = '') => {
    const response = await app.fetch(
      new Request(`${origin}/_sleek/fn/${id}`, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
    return { result: await response.json(), cookie: response.headers.getSetCookie()[0]?.split(';')[0] }
  }
  const register = async (username: string) => {
    const { cookie } = await call('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret12' })
    expect(cookie).toBeTruthy()
    return cookie!
  }
  const rpc = async (id: string, input: unknown, cookie: string) => {
    const { result } = await call(id, input, cookie)
    expect(result._tag).toBe('Success')
    return result.value
  }
  const get = async (path: string, cookie = '') => {
    await new Promise((resolve) => setTimeout(resolve))
    shared.mockClear()
    const response = await app.fetch(new Request(origin + path, { headers: cookie ? { cookie } : {} }))
    const body = await response.text()
    if (cookie) {
      expect(shared).not.toHaveBeenCalled()
      expect(response.headers.get('cache-control'), path).toBe('private, no-store')
    }
    return { body, response }
  }
  const read = (target: string, cookie: string): Promise<EditorState> => rpc('DraftsApi.get', { target }, cookie)
  const save = async (target: string, title: string, cookie: string): Promise<EditorState> => {
    const { articleId, revision } = await read(target, cookie)
    return rpc('DraftsApi.save', { target, articleId, revision, draft: text(title) }, cookie)
  }
  const ada = await register('ada')
  const ben = await register('ben')
  await rpc('ArticlesApi.create', text('Original'), ada)
  return { ada, ben, app, get, call, rpc, read, save, shared }
}
