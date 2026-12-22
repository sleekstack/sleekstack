import { expect, it } from 'vitest'
import { checkCoverExport, coverPaths } from './cover-export'
import { origin, previewFixture } from './draft-preview'

it('writes anonymous Home and tag snapshots but never exports saved text or preview routes', async () => {
  const { ada, ben, app, save, get, shared } = await previewFixture()
  const markers = ['AdaUnpublished', 'BenUnpublished', 'AdaRevision'] as const
  await save('', markers[0], ada)
  await save('', markers[1], ben)
  await save('original', markers[2], ada)
  const paths = ['/preview', '/preview/original', '/de/preview', '/de/preview/original']
  for (const phase of ['before', 'after']) {
    if (phase === 'after') {
      expect(await app.prerenderReport(origin)).toEqual(
        expect.arrayContaining(coverPaths.map((path) => ({ path, status: 'stored' }))),
      )
    }
    expect((await get('/preview', ada)).body).toContain(markers[0])
    expect((await get('/preview', ben)).body).toContain(markers[1])
    expect((await get('/preview/original', ada)).body).toContain(markers[2])
    for (const path of coverPaths) {
      for (const cookie of [ada, ben, '']) {
        const { body, response } = await get(path, cookie)
        expect(response.status).toBe(200)
        expect(body).toContain('Original')
        expect(body).toContain('data-sleek-hydrate')
        for (const marker of [...markers, '/preview', 'savedDraft', 'previewText']) expect(body).not.toContain(marker)
        if (!cookie) {
          expect(shared).toHaveBeenCalled()
          expect(body).not.toMatch(/ada@x.io|ben@x.io/)
        } else expect(body).toContain(cookie === ada ? 'ada@x.io' : 'ben@x.io')
      }
    }
    await checkCoverExport(app, origin, phase, [...markers, '/preview', 'ada@x.io', 'ben@x.io'])
    expect((await app.prepareExport(origin, paths)).pages).toEqual(
      paths.map((path) => ({ path, status: 'unsupported', reason: 'guarded' })),
    )
  }
})
