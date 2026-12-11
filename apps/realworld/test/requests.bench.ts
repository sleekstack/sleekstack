// What a request costs on the server, through the real app: a server-rendered page, a Server Service call and a REST
// call, against an in-memory database with a few articles. Run with `pnpm --filter realworld bench`.
import { bench, describe } from 'vitest'

process.env.CONDUIT_DB = ':memory:'
const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  )

const registered = await (
  await post('/api/users', { user: { username: 'bench', email: 'bench@x.io', password: 'secret12' } })
).json()
const auth = { authorization: `Token ${registered.user.token}` }
for (let i = 0; i < 20; i++)
  await post(
    '/api/articles',
    { article: { title: `Bench ${i}`, description: 'd', body: '# B\n\nbody', tagList: ['b'] } },
    auth,
  )

describe('requests', () => {
  bench('the home page, signed out (page cache)', async () => {
    await (await app.fetch(new Request(`${ORIGIN}/`))).text()
  })
  bench('an article page', async () => {
    await (await app.fetch(new Request(`${ORIGIN}/article/bench-0`))).text()
  })
  bench('a Server Service call: ArticlesApi.list', async () => {
    await (await post('/_sleek/fn/ArticlesApi.list', { limit: 10, offset: 0 })).json()
  })
  bench('a REST call: GET /api/articles', async () => {
    await (await app.fetch(new Request(`${ORIGIN}/api/articles?limit=10`))).json()
  })
})
