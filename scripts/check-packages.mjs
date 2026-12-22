// Before a release: every published package's export targets are in the files it publishes, and each one loads in
// plain Node, as an app's server and tools load them from node_modules. Run after `pnpm build`.
// Run with stdin closed (`pnpm check:packages` does): `@sleekstack/storage/remote-decode` is a child-process program
// that reads all of stdin on import, so an open stdin, as in the Release job, would hang the check.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const failures = []
for (const dir of readdirSync(path.join(root, 'packages'))) {
  const pkgDir = path.join(root, 'packages', dir)
  const pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'))
  if (pkg.private) continue
  const packed = new Set(
    JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: pkgDir, encoding: 'utf8' }))[0].files.map(
      (f) => f.path,
    ),
  )
  // Without `exports` the package is a command (`bin`): checked for presence, never run.
  const entries = Object.entries(pkg.exports ?? { '.': pkg.main })
  for (const [subpath, target] of entries) {
    const name = path.posix.join(pkg.name, subpath)
    for (const file of typeof target === 'string' ? [target] : Object.values(target)) {
      const rel = path.posix.normalize(file)
      if (!packed.has(rel)) failures.push(`${name}: ${rel} is not published`)
      else if (!existsSync(path.join(pkgDir, rel))) failures.push(`${name}: ${rel} is not built`)
    }
    const js = typeof target === 'string' ? target : (target.import ?? target.default)
    if (!js || !pkg.exports) continue
    try {
      await import(pathToFileURL(path.join(pkgDir, js)).href)
    } catch (error) {
      failures.push(`${name}: ${String(error).split('\n')[0]}`)
    }
  }
}
for (const failure of failures) console.error(failure)
process.exit(failures.length ? 1 : 0)
