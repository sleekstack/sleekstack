import { expect, it } from 'vitest'
import { origin, previewFixture, text } from './draft-preview'

it('keeps the last successful save visible while the next save is in transit', async () => {
  const { ada, app, get, save } = await previewFixture()
  const { target, articleId, revision } = await save('', 'LastSave', ada)
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const pending = app.fetch(
    new Request(`${origin}/_sleek/fn/DraftsApi.save`, {
      method: 'POST',
      headers: { origin, cookie: ada, 'content-type': 'application/json' },
      body: readable,
      duplex: 'half',
    } as RequestInit),
  )
  const data = JSON.stringify({ target, articleId, revision, draft: text('NextSave') })
  try {
    await writer.write(new TextEncoder().encode(data.slice(0, -1)))
    const { body } = await get('/preview', ada)
    expect(body).toContain('LastSaveBody')
    expect(body).not.toContain('NextSave')
  } finally {
    await writer.write(new TextEncoder().encode('}'))
    await writer.close()
  }
  expect(await (await pending).json()).toMatchObject({ _tag: 'Success' })
  expect((await get('/preview', ada)).body).toContain('NextSaveBody')
})

it('opens only the last saved text in a separate tab and preserves both editor targets', async () => {
  const { ada, get, save, read, rpc } = await previewFixture()
  for (const target of ['', 'original']) {
    const suffix = target ? `/${target}` : ''
    const path = `/preview${suffix}`
    const editor = `/editor${suffix}`
    expect((await get(path, ada)).body).toContain('No saved version to preview')
    const title = target ? 'PrivateRevision' : 'PrivateNew'
    const state = await save(target, title, ada)
    for (const base of ['', '/de']) {
      const link = (await get(base + editor, ada)).body.match(/<a [^>]*target="_blank"[^>]*>/g)
      expect(link?.some((tag) => tag.includes(`href="${base}${path}"`))).toBe(true)
      const { response, body } = await get(base + path, ada)
      expect(response.status).toBe(200)
      expect(body).toContain(base ? 'Private Vorschau' : 'Private preview')
      expect(body).toMatch(new RegExp(`<h1>[^<]*${title}</h1>`))
      expect(body).toContain(`<strong>${title}Body</strong>`)
      expect(body).not.toContain('Publish Article')
      expect(body).not.toContain(state.revision)
      expect(body).not.toContain('previewUrl')
      expect((await get(base + editor, ada)).body).toContain(title)
    }
    expect(await read(target, ada)).toEqual(state)
  }
  const article = (await get('/article/original')).body
  expect(article).toContain('OriginalBody')
  expect(article).not.toMatch(/PrivateRevision|PrivateNew/)
  expect((await get('/')).body).not.toMatch(/PrivateRevision|PrivateNew/)
  const { articleId, revision } = await read('', ada)
  await rpc('ArticlesApi.create', { ...text('PrivateNew'), editor: { target: '', articleId, revision } }, ada)
  expect((await get('/preview', ada)).body).not.toContain('PrivateNew')
  expect((await read('', ada)).draft).toBeNull()
  const edit = await read('original', ada)
  await rpc(
    'ArticlesApi.update',
    {
      slug: 'original',
      article: text('PrivateRevision'),
      editor: { target: edit.target, articleId: edit.articleId, revision: edit.revision },
    },
    ada,
  )
  expect((await get('/preview/original', ada)).response.status).toBe(404)
  expect((await get('/preview/privaterevision', ada)).body).toContain('No saved version to preview')
})

it('scopes copied addresses and direct reads to the current Session and loses access on logout', async () => {
  const { ada, ben, get, save, call, read } = await previewFixture()
  await save('', 'AdaOnly', ada)
  await save('', 'BenOnly', ben)
  const revision = await save('original', 'AdaEdit', ada)
  for (const [cookie, own, other] of [
    [ada, 'AdaOnly', 'BenOnly'],
    [ben, 'BenOnly', 'AdaOnly'],
  ] as const) {
    const { body } = await get('/preview', cookie)
    expect(body).toContain(own)
    expect(body).not.toContain(other)
    expect((await read('', cookie)).draft).toEqual(text(own))
  }
  expect((await get('/preview/original', ada)).body).toContain('AdaEdit')
  expect((await call('IdentityApi.logout', undefined, ada)).cookie).toMatch(/=$/)
  for (const [target, cookie] of [
    ['original', ben],
    ['original', ''],
    ['', ''],
  ] as const) {
    const { body, response } = await get(target ? `/preview/${target}` : '/preview', cookie)
    if (!cookie) expect(response.headers.get('location')).toBe('/login')
    else expect(response.status).toBe(404)
    const { result } = await call('DraftsApi.get', { target }, cookie)
    expect(result._tag).toBe('Failure')
    const output = body + JSON.stringify(result)
    expect(output).not.toMatch(/AdaOnly|AdaEdit|ada@x.io/)
    expect(output).not.toContain(revision.revision)
  }
})
