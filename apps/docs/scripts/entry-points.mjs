// Shared by generate-api.mjs and test/api-coverage.test.ts: the one list of public entry points
// (a package's `./internal` subpath is adapter plumbing, never public); `./jsx-dev-runtime` only re-exports `./jsx-runtime` for dev builds.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
export const PACKAGES = [
  'core',
  'runtime',
  'record',
  'query',
  'ui',
  'start',
  'db',
  'model',
  'auth',
  'observability',
  'cache',
  'events',
  'jobs',
  ,
  'mail',
  ,
  'notifications',
  ,
  'storage',
  ,
  'realtime',
  'i18n',
  'pacer',
  'virtual',
  'table',
  'ranger',
  'admin',
]

/** @returns {{ pkg: string, name: string, entry: string, file: string, route: string }[]} */
export function resolveEntryPoints() {
  return PACKAGES.flatMap((pkg) => {
    const dir = join(repoRoot, 'packages', pkg)
    const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const subpaths = json.exports
      ? Object.entries(json.exports)
          // Node resolves this executable by package name, but it exposes no library symbols.
          .filter(([key]) => !(pkg === 'storage' && key === './remote-decode'))
          .filter(([key]) => key !== './internal' && key !== './jsx-dev-runtime')
          .map(([key, v]) => [key, typeof v === 'string' ? v : (v.types ?? v.default)])
      : [['.', json.types]]
    return subpaths
      .filter(([, rel]) => !String(rel).endsWith('.md'))
      .map(([key, rel]) => {
        if (!rel) throw new Error(`${json.name}: no types for export "${key}"`)
        // Built packages point types at dist; document the source the d.ts was emitted from.
        const file = join(dir, String(rel).replace(/^(\.\/)?dist\/(.*)\.d\.ts$/, 'src/$2.ts'))
        if (!existsSync(file)) throw new Error(`${json.name}: entry point "${key}" resolves to missing file ${file}`)
        const entry = key === '.' ? 'index' : key.replace(/^\.\//, '')
        return {
          pkg,
          name: key === '.' ? json.name : `${json.name}/${entry}`,
          entry,
          file,
          route: entry === 'index' ? `/docs/api/${pkg}` : `/docs/api/${pkg}/${entry}`,
        }
      })
  })
}
