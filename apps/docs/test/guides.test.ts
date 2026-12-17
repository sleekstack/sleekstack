import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contentDir } from '../scripts/check-links.mjs'
import { repoRoot } from '../scripts/entry-points.mjs'

const guides = readdirSync(contentDir).filter((f) => f.endsWith('.mdx'))
const read = (f: string) => readFileSync(join(contentDir, f), 'utf8')

/** Absolute paths of every `<include>` in a guide, resolved relative to the guide file. */
const includesOf = (f: string) =>
  [...read(f).matchAll(/<include>([^<#]+)(?:#[^<]*)?<\/include>/g)].map((m) => resolve(contentDir, m[1]!.trim()))

const scope = [
  'index',
  'getting-started',
  'folder-structure',
  'routing',
  'ui',
  'atoms',
  'forms',
  'records',
  'queries',
  'pacer',
  'virtual',
  'table',
  'ranger',
  'server',
  'database',
  'auth',
  'config',
  'observability',
  'cache',
  'security',
  'events',
  'jobs',
  'mail',
  'notifications',
  'realtime',
  'storage',
  'i18n',
  'controllers',
  'testing',
  'cli',
  'deploy',
  'errors',
  'vite',
  'upgrading',
]

describe('guides', () => {
  it('every Scope guide exists and is in the sidebar', () => {
    const pages: string[] = JSON.parse(read('meta.json')).pages
    for (const slug of scope) {
      expect(guides, slug).toContain(`${slug}.mdx`)
      expect(pages, slug).toContain(slug)
    }
  })

  it('have no inline code fences; code comes from includes', () => {
    expect(guides.filter((f) => /^\s*(```|~~~)/m.test(read(f)))).toEqual([])
  })

  it('name every package of the repo', () => {
    const packages = readdirSync(join(repoRoot, 'packages')).flatMap((dir) => {
      const manifest = join(repoRoot, 'packages', dir, 'package.json')
      return existsSync(manifest) ? [JSON.parse(readFileSync(manifest, 'utf8')).name as string] : []
    })
    const text = guides.map(read).join('\n')
    expect(packages.filter((name) => !new RegExp(`${name.replace('/', '\\/')}(?![\\w-])`).test(text))).toEqual([])
  })

  it('include only existing files of the realworld app', () => {
    const allowed = [join(repoRoot, 'apps/realworld')]
    const bad = guides.flatMap((f) =>
      includesOf(f)
        .filter((p) => !existsSync(p) || !allowed.some((dir) => !relative(dir, p).startsWith('..')))
        .map((p) => `${f}: ${relative(contentDir, p)}`),
    )
    expect(bad).toEqual([])
  })
})
