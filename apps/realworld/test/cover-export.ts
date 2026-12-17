import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Start } from '@sleekstack/start'
import { inDocument } from '@sleekstack/start/node'
import { expect } from 'vitest'
import { selection, snapshot } from '../../../packages/cli/src/export'
import type { Article } from '../modules/articles'

const { JSDOM }: { JSDOM: new (html: string) => { window: Window } } = createRequire(import.meta.url)('jsdom')
const root = join(import.meta.dirname, '..')
const template = readFileSync(join(root, 'index.html'), 'utf8')
export const coverPaths = ['/', '/de', '/tag/travel', '/de/tag/travel']
export const liveDimensions = { width: 640, height: 320 }

export function checkPublishedCover(article: Article, live?: string) {
  expect(article.slug).toBe('original')
  if (live) expect(article).toMatchObject({ coverUrl: live, coverDimensions: liveDimensions })
  else {
    expect(article).not.toHaveProperty('coverUrl')
    expect(article).not.toHaveProperty('coverDimensions')
  }
}

export async function checkCoverExport(
  app: Start,
  origin: string,
  label: string,

  secrets: readonly (string | Buffer)[],
  live?: string,
) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'conduit-cover-export-'))
  try {
    // Use the same guarded release as the CLI, with source assets so the test needs no production build.
    const config = selection(dir, ['--origin', origin, '--out', 'release', ...coverPaths])
    const { pages, publish } = await app.prepareExport(origin, coverPaths)
    const report = await snapshot(
      { ...config, client: join(root, 'public') },
      {
        publish,
        asset: (url) => app.fetch(new Request(url)),
        pages: await Promise.all(
          pages.map(async (page) => {
            if (page.status !== 'prepared') return page
            const { response, ...rest } = page
            return { ...rest, body: await inDocument(response, template).text() }
          }),
        ),
      },
    )
    expect(
      report.map(({ path, status }) => [path, status]),
      label,
    ).toEqual(coverPaths.map((path) => [path, 'complete']))
    const forbidden = [
      'draft-covers',
      'article-images',
      'previewUrl',
      'cover_key',
      'cover_action',
      'coverKey',
      'coverAction',
      'savedDraft',
      '"action":"remove"',
      '"action":"replace"',
      '"cover":',
      '"revision":',
      ...secrets,
    ]
    const scan = (name: string, data: Buffer) => {
      for (const marker of forbidden) {
        expect(data.includes(marker), `${label}: private marker in ${name}`).toBe(false)
        if (Buffer.isBuffer(marker))
          expect(data.includes(marker.toString('base64')), `${label}: encoded draft in ${name}`).toBe(false)
      }
    }
    scan('report', Buffer.from(JSON.stringify(report)))
    const files = readdirSync(config.out, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    for (const entry of files) {
      const path = join(entry.parentPath, entry.name)
      scan(entry.name, Buffer.from(path))
      scan(entry.name, readFileSync(path))
    }
    for (const item of report) {
      if (item.status !== 'complete') throw new Error(`${label}: ${item.path} was not exported`)
      expect(item.assets.length).toBeGreaterThan(0)
      for (const asset of item.assets) expect(readFileSync(join(config.out, asset)).length).toBeGreaterThan(0)
      const { window } = new JSDOM(readFileSync(join(config.out, item.file), 'utf8'))
      try {
        const doc = window.document
        const path = item.path.replace(/^\/de(?=\/|$)/, '') || '/'
        expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(origin + item.path)
        expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(origin + item.path)
        expect(doc.querySelector('a[href$="/article/original"]')).toBeTruthy()
        const loaders = JSON.parse(doc.querySelector('[data-sleek-hydrate]')!.textContent!).transfer.loaders
        expect(loaders[JSON.stringify(['viewer', path])]).toBeNull()
        const articles = Object.values<{ articles?: Article[] }>(loaders).flatMap((value) => value?.articles ?? [])
        expect(articles, label).toHaveLength(1)
        checkPublishedCover(articles[0]!, live)
      } finally {
        window.close()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
