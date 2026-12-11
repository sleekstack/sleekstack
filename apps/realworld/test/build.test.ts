// `sleekstack build` makes the standalone server the Docker image runs: built here, started as `node`, and asked for
// pages, assets, the REST API and an Open Graph card (the bundled fonts, the native renderer).
import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import * as path from 'node:path'
import { afterAll, expect, it } from 'vitest'

const root = path.join(__dirname, '..')
let server: ChildProcess | undefined
afterAll(() => void server?.kill())

it('builds a standalone Node server that serves the app', { timeout: 180_000 }, async () => {
  const built = execFileSync(path.join(root, 'node_modules/.bin/sleekstack'), ['build'], {
    cwd: root,
    encoding: 'utf8',
  })
  expect(built).toContain('built dist/client and dist/server')

  server = spawn(process.execPath, ['dist/server/index.js'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', PORT: '0', CONDUIT_DB: ':memory:', CONDUIT_SECRET: 's3cret' },
  })
  const port = await new Promise<string>((resolve, reject) => {
    server!.stdout!.on('data', (chunk: Buffer) => {
      const found = /port: (\d+)/.exec(String(chunk))
      if (found) resolve(found[1]!)
    })
    server!.on('exit', (code) => reject(new Error(`the server exited with ${code}`)))
  })
  const base = `http://127.0.0.1:${port}`

  const home = await (await fetch(`${base}/`)).text()
  expect(home).toMatch(/^<!doctype html>\s*<html lang="en">/)
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(home)![1]!
  const asset = await fetch(`${base}${script}`)
  expect([asset.status, asset.headers.get('cache-control')]).toEqual([200, 'public, max-age=31536000, immutable'])
  expect(await (await fetch(`${base}/de`)).text()).toMatch(/<html lang="de">/)

  const json = (body: unknown, token?: string) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Token ${token}` }) },
    body: JSON.stringify(body),
  })
  const user = await fetch(
    `${base}/api/users`,
    json({ user: { username: 'ship', email: 's@x.io', password: 'secret12' } }),
  )
  const { token } = (await user.json()).user
  await fetch(`${base}/api/articles`, json({ article: { title: 'Shipped', description: 'd', body: 'b' } }, token))
  const card = await fetch(`${base}/article/shipped/opengraph-image.png`)
  expect([card.status, card.headers.get('content-type')]).toEqual([200, 'image/png'])
})

// The client's size budget, gzipped: the entry every page loads (the Effect runtime and the framework), any one route's
// chunk, and every chunk together. Raise one deliberately, in the change that needs it.
const BUDGET = { entry: 115_000, chunk: 20_000, total: 175_000 }

it('keeps the client bundle within its size budget', () => {
  const assets = path.join(root, 'dist/client/assets')
  const sizes = Object.fromEntries(
    readdirSync(assets)
      .filter((file) => file.endsWith('.js'))
      .map((file) => [file, gzipSync(readFileSync(path.join(assets, file))).byteLength]),
  )
  const entry = /src="\/assets\/([^"]+\.js)"/.exec(readFileSync(path.join(root, 'dist/client/index.html'), 'utf8'))![1]!
  const chunks = Object.entries(sizes).filter(([file]) => file !== entry)
  const total = Object.values(sizes).reduce((a, b) => a + b, 0)
  expect({
    entry: sizes[entry]! <= BUDGET.entry || sizes[entry],
    over: chunks.filter(([, size]) => size > BUDGET.chunk),
    total: total <= BUDGET.total || total,
  }).toEqual({ entry: true, over: [], total: true })
})
