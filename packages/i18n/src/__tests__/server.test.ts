import { routes } from '@sleekstack/router'
import { describe, expect, it } from 'vitest'
import { languages } from '../server'

const { middleware, preference } = languages({
  locales: ['en', 'de'],
  bases: { en: '', de: '/de' },
  cookie: 'lang',
  table: routes({ home: '/', about: '/about' }),
})
const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://site.example${path}`, { headers })

describe('languages', () => {
  it('a saved choice wins over Accept-Language; a duplicate or unknown one counts as none', () => {
    const prefer = (cookie: string, language = 'en') => preference(new Headers({ cookie, 'accept-language': language }))
    expect([prefer('lang=de'), prefer('lang=de; lang=en'), prefer('lang=fr', 'de-AT'), prefer('langx=de')]).toEqual([
      'de',
      'en',
      'de',
      'en',
    ])
  })

  it('direct entry to / redirects to the preferred segment with the query; a same-site link does not', () => {
    const direct = middleware(get('/?a=1', { cookie: 'lang=de', 'sec-fetch-site': 'none' }), '')
    expect(direct instanceof Response && [direct.status, direct.headers.get('location')]).toEqual([302, '/de?a=1'])
    const linked = middleware(get('/', { cookie: 'lang=de', 'sec-fetch-site': 'same-origin' }), '')
    expect(linked).toMatchObject({ headers: { 'content-language': 'en' }, privateResponse: true })
  })

  it('the default-language marker is removed before routing, keeping the other pairs as sent', () => {
    expect(middleware(get('/?x=a%20b&__sleek_lang=en&x=2', { cookie: 'lang=de' }), '')).toMatchObject({
      rewrite: '/?x=a%20b&x=2',
    })
  })

  it("labels a Page with its segment's language and leaves other paths alone", () => {
    expect([middleware(get('/about'), '/de'), middleware(get('/about'), ''), middleware(get('/nope'), '')]).toEqual([
      { headers: { 'content-language': 'de' } },
      { headers: { 'content-language': 'en' } },
      undefined,
    ])
  })
})
