/**
 * Runs a JavaScript file made for Node on thence, whose own programs cannot import `node:` modules: a package can, so
 * `bin/sleekstack-thence.js` hands over to this. The file stays unbundled, with its own `import.meta.url` and signals.
 */
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** `name` as a file, else the command of that name in the app's package `name` (`vite`, `vitest`, `sleekstack`). */
const fileOf = (name: string): string => {
  if (statSync(name, { throwIfNoEntry: false })?.isFile()) return resolve(name)
  const require = createRequire(resolve('package.json'))
  const manifest = require.resolve(`${name}/package.json`)
  const { bin } = require(manifest) as { bin: string | Record<string, string> }
  return join(dirname(manifest), typeof bin === 'string' ? bin : bin[name]!)
}

/** Loads the file or command named by the first argument, which then sees the arguments after it as its own. */
export const load = async (): Promise<void> => {
  const [name, ...args] = process.argv.slice(2)
  if (name === undefined) {
    console.error('Usage: sleekstack-thence <file.js | package> [arguments]')
    process.exit(2)
  }
  const file = fileOf(name)
  process.argv = [process.execPath, file, ...args]
  // What it starts with `process.execPath`, as Vitest does its workers, is a file for Node and not a thence program.
  process.env['BUN_BE_BUN'] = '1'
  await import(pathToFileURL(file).href)
}
