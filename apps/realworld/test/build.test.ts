// `sleekstack build` makes the standalone server the Docker image runs: built here, started as `node`, and asked for
// pages, assets, the REST API and an Open Graph card (the bundled fonts, the native renderer).
import { execFileSync, spawn } from 'node:child_process'
import { request } from 'node:http'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { createServer } from 'vite'
import { Effect, Redacted } from 'effect'
import { publish } from '@sleekstack/realtime'
import { postgresRealtime } from '@sleekstack/realtime/postgres'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import * as path from 'node:path'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { bellFrames } from './bell'
import { builtinEnvironments } from 'vitest/runtime'
import { layOutRows } from './layout'
import { checkTouchIcons } from './touch-icons'

const root = path.join(__dirname, '..')
const build = (root: string) => {
  const built = execFileSync(path.join(root, 'node_modules/.bin/sleekstack'), ['build'], {
    cwd: root,
    env: { ...process.env, PUBLIC_CONDUIT_URL: 'https://build.example' },
    encoding: 'utf8',
    timeout: 150_000,
  })
  expect(built).toContain('built dist/client and dist/server')
}

beforeAll(() => build(root), 180_000)
const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!()
})

it('runs the installed avatar decoder with only compiled files, no app environment and no checkout', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'conduit-avatar-'))
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
  const installed = path.dirname(createRequire(import.meta.url).resolve('@sleekstack/storage'))
  const target = path.join(dir, 'node_modules/@sleekstack/storage')
  cpSync(installed, path.join(target, 'dist'), { recursive: true })
  cpSync(path.join(installed, '../package.json'), path.join(target, 'package.json'))
  symlinkSync(path.join(installed, '../node_modules'), path.join(target, 'node_modules'), 'dir')
  const input = await sharp({ create: { width: 512, height: 32, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {remoteImageIO} from '@sleekstack/storage'
    import {readFileSync} from 'node:fs'
    import {ChildProcess} from 'node:child_process'
    import assert from 'node:assert/strict'
    const children=[]
    const spawn=ChildProcess.prototype.spawn
    ChildProcess.prototype.spawn=function(options){
      assert(!('CONDUIT_SECRET' in options.env))
      children.push(this)
      return spawn.call(this,options)
    }
    const bytes=readFileSync(0)
    const controller=new AbortController()
    const pending=remoteImageIO.decode(bytes,64,4000000,controller.signal)
    controller.abort()
    await assert.rejects(pending)
    assert.equal(children[0].signalCode,'SIGKILL')
    const image=await remoteImageIO.decode(bytes,64,4000000,new AbortController().signal)
    assert.equal(children.length,2)
    for(const child of children) assert(!child.spawnargs.join(' ').includes('avatar-secret'))
    process.stdout.write(image)
  `,
    ],
    { cwd: dir, input, timeout: 10000, env: { BUN_BE_BUN: '1', CONDUIT_SECRET: 'avatar-secret' } },
  )
  expect(await sharp(output).metadata()).toMatchObject({ format: 'webp', width: 64 })
})

const assetHashes = () => {
  const dir = path.join(root, 'dist/client/assets')
  return readdirSync(dir)
    .sort()
    .map((file) => [
      file,
      createHash('sha256')
        .update(readFileSync(path.join(dir, file)))
        .digest('hex'),
    ])
}

const deployment = (app = root) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'conduit-node-'))
  cleanup.push(() => rmSync(cwd, { recursive: true, force: true }))
  const db = path.join(cwd, 'conduit.db')
  const start = (entry: string, extra: NodeJS.ProcessEnv = {}, host = process.execPath) => {
    const child = spawn(host, [path.join(app, 'dist/server', entry)], {
      cwd,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '0',
        CONDUIT_DB: db,
        CONDUIT_SECRET: 's3cret',
        SLEEK_JOBS_WORKER: undefined,
        CONDUIT_SMTP_URL: undefined,
        CONDUIT_REALTIME_POSTGRES_URL: undefined,
        CONDUIT_TEST_REALTIME_POSTGRES_URL: undefined,
        SLEEK_PUBLIC_ORIGIN: undefined,
        SLEEK_RUNTIME_PUBLIC: undefined,
        PUBLIC_CONDUIT_URL: undefined,
        ...extra,
      },
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk
      })
    const closed = once(child, 'close').then(([code]) => code)
    const stop = async (signal: NodeJS.Signals = 'SIGTERM') => {
      child.kill(signal)
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
      try {
        return await closed
      } finally {
        clearTimeout(timer)
      }
    }
    cleanup.push(async () => {
      await stop()
    })
    const wait = async (pattern: RegExp) => {
      await expect.poll(() => output, { timeout: 10_000 }).toMatch(pattern)
      return pattern.exec(output)!
    }
    return { child, stop, wait, closed, log: () => output }
  }
  return { start, db, cwd }
}

it.each([
  ['https://EN.conduit.test:8443', undefined],
  [undefined, undefined],
  ['https://de.conduit.test', 'https://en.conduit.test'],
])('rejects invalid locale domains before listening (%s, %s)', async (de, pin) => {
  const server = deployment().start('index.js', {
    SLEEK_RUNTIME_PUBLIC: 'PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL',
    PUBLIC_CONDUIT_URL: 'https://en.conduit.test',
    PUBLIC_CONDUIT_DE_URL: de,
    SLEEK_PUBLIC_ORIGIN: pin,
  })
  await server.wait(/PUBLIC_CONDUIT_DE_URL|SLEEK_PUBLIC_ORIGIN|listening on/)
  expect(server.log()).not.toContain('listening on')
  expect(await server.closed).toBe(1)
})

it('checks locale domains before serving the built document or assets', async () => {
  const server = deployment().start('index.js', {
    SLEEK_RUNTIME_PUBLIC: 'PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL',
    PUBLIC_CONDUIT_URL: 'https://en.conduit.test',
    PUBLIC_CONDUIT_DE_URL: 'https://de.conduit.test',
  })
  const [, port] = await server.wait(/port: (\d+)/)
  const get = (host: string, path: string) =>
    new Promise<[number | undefined, string]>((resolve, reject) => {
      request(`http://127.0.0.1:${port}`, { path, headers: { host, 'x-forwarded-host': 'en.conduit.test' } }, (res) => {
        let body = ''
        res.setEncoding('utf8').on('data', (chunk) => {
          body += chunk
        })
        res.on('end', () => resolve([res.statusCode, body]))
      })
        .on('error', reject)
        .end()
    })
  expect(await get('other.test', '/robots.txt')).toEqual([400, ''])
  expect(await get('other.test', '/de')).toEqual([400, ''])
  const [, german] = await get('de.conduit.test', '/')
  const [, english] = await get('en.conduit.test', '/')
  expect(german).toContain('Startseite')
  expect(english).toContain('Global Feed')
  expect(await get('de.conduit.test', '/')).toEqual([200, german])
  expect(await get('en.conduit.test', '/')).toEqual([200, english])
  const [status, html] = await get('de.conduit.test', '/login')
  expect(status).toBe(200)
  expect(html).toContain('<html lang="de"')
  expect(html).toContain('Startseite')
})

// The systems thence has a binary for.
it.runIf(['darwin-arm64', 'linux-arm64', 'linux-x64'].includes(`${process.platform}-${process.arch}`))(
  'runs the same web and Worker entries on thence',
  { timeout: 60_000 },
  async () => {
    const { start, cwd } = deployment()
    const thence = path.join(root, 'node_modules/.bin/sleekstack-thence')
    // Set when this test itself runs on thence, where it would make thence run a program as plain Bun.
    const env = { XDG_CACHE_HOME: path.join(cwd, 'cache'), BUN_BE_BUN: undefined }
    const web = start('index.js', { ...env, SLEEK_JOBS_WORKER: 'false' }, thence)
    const [, port] = await web.wait(/port: (\d+)/)
    const origin = `http://127.0.0.1:${port}`
    const registered = await fetch(`${origin}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: { username: 'ada', email: 'ada@x.io', password: 'secret12' } }),
    })
    expect(registered.status, web.log()).toBe(201)
    expect(await (await fetch(origin)).text()).toContain('Global Feed')
    const worker = start('worker.js', env, thence)
    await worker.wait(/Worker ready/)
    await worker.wait(/mail to ada@x\.io/)
    expect(await worker.stop()).toBe(0)
  },
)

it('refuses invalid avatar settings before listening', async () => {
  const server = deployment().start('index.js', { CONDUIT_AVATAR_ORIGINS: 'https://private-marker.example/path' })
  await server.wait(/CONDUIT_AVATAR|listening on/)
  expect(server.log()).not.toMatch(/listening on|private-marker/)
  expect(await server.closed).not.toBe(0)
})

it('pins the standalone avatar request and rechecks DNS after a redirect', async () => {
  const { start, cwd } = deployment()
  const png = await sharp({ create: { width: 512, height: 32, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
  writeFileSync(path.join(cwd, 'photo.png'), png)
  writeFileSync(
    path.join(cwd, 'provider.cjs'),
    `
    const { Resolver } = require('node:dns/promises')
    const { Readable } = require('node:stream')
    const { readFileSync } = require('node:fs')
    const assert = require('node:assert/strict')
    let answers=0
    Resolver.prototype.resolve4=async (name)=>{
      assert.equal(name,'images.test')
      answers++
      return answers===3 ? ['127.0.0.1'] : ['8.8.8.8']
    }
    Resolver.prototype.resolve6=async ()=>{throw Object.assign(new Error(),{code:'ENODATA'})}
    require('node:https').get=(options,callback)=>{
      console.log('avatar dial',options.hostname)
      assert.equal(options.hostname,'8.8.8.8')
      assert.equal(options.servername,'images.test')
      assert.equal(options.agent,false)
      assert.deepEqual(Object.keys(options.headers).sort(),['accept','accept-encoding','host'])
      const image=Readable.from([readFileSync('photo.png')])
      image.statusCode=answers===2?302:200
      image.headers={location:'/another'}
      callback(image)
      return image
    }
    require('node:module').syncBuiltinESMExports()
  `,
  )
  const server = start('index.js', {
    NODE_OPTIONS: '--require=./provider.cjs',
    BUN_OPTIONS: '--preload=./provider.cjs',
    CONDUIT_AVATAR_ORIGINS: 'https://images.test',
  })
  const [, port] = await server.wait(/port: (\d+)/)
  const origin = `http://127.0.0.1:${port}`
  const call = (method: string, input: unknown, cookie = '') =>
    fetch(`${origin}/_sleek/fn/IdentityApi.${method}`, {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  const registered = await call('register', { username: 'portrait', email: 'portrait@x.io', password: 'secret12' })
  const cookie = registered.headers.getSetCookie()[0]!.split(';')[0]!
  expect((await call('update', { image: 'https://images.test/photo' }, cookie)).status).toBe(200)
  const get = () => fetch(`${origin}/avatars/portrait?w=64`, { headers: { cookie } })
  const resized = await get()
  expect(resized.status, server.log()).toBe(200)
  expect(await sharp(Buffer.from(await resized.arrayBuffer())).metadata()).toMatchObject({ width: 64, format: 'webp' })
  expect((await get()).status).toBe(404)
  expect((await get()).status).toBe(200)
  expect(server.log().match(/avatar dial/g)).toHaveLength(3)
})

const standalone = async (app: string) => {
  if (app !== root) build(app)
  const server = deployment(app).start('index.js')
  const [, port] = await server.wait(/port: (\d+)/)
  return { base: `http://127.0.0.1:${port}`, server }
}

const isolatedApp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'conduit-assets-'))
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of readdirSync(root)) {
    if (file.startsWith('.') || ['data', 'dist', 'node_modules', 'test'].includes(file) || file.endsWith('.gen.d.ts'))
      continue
    cpSync(path.join(root, file), path.join(dir, file), { recursive: true })
  }
  symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir')
  const config = JSON.parse(readFileSync(path.join(root, 'tsconfig.json'), 'utf8'))
  config.extends = path.resolve(root, config.extends)
  writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify(config))
  return dir
}

it('refreshes both Standalone touch icons when the SVG changes', { timeout: 180_000 }, async () => {
  const svg = readFileSync(path.join(root, 'public/icon.svg'))
  const first = await checkTouchIcons((await standalone(root)).base, svg)
  const dir = isolatedApp()
  const changed = Buffer.from(svg.toString().replace('#5cb85c', '#224466'))
  writeFileSync(path.join(dir, 'public/icon.svg'), changed)
  const next = await checkTouchIcons((await standalone(dir)).base, changed)
  for (const href of next) expect(first).not.toContain(href)
})

it('serves the same font rules and files in development and Standalone', async () => {
  const { base } = await standalone(root)
  const vite = await createServer({ root, logLevel: 'error', server: { port: 0, watch: null } })
  cleanup.push(() => vite.close())
  await vite.listen()
  const css = await (await fetch(`${base}/_sleek/fonts.css`)).text()
  expect(css).toBe(await (await fetch(`${vite.resolvedUrls!.local[0]}_sleek/fonts.css`)).text())
  expect(await (await fetch(base)).text()).toContain('/_sleek/fonts.css')
  expect(css).toMatch(/titillium-web-700\.woff2[^}]+font-display:swap}/)
  for (const [, src] of css.matchAll(/src:url\("([^"]+)"\)/g)) {
    const response = await fetch(base + src)
    expect(response.status, src).toBe(200)
    expect(Buffer.from(await response.arrayBuffer()).toString('ascii', 0, 4)).toBe('wOF2')
  }
})

it('builds a standalone Node server that serves the app', { timeout: 180_000 }, async () => {
  const { base } = await standalone(root)

  const home = await (await fetch(`${base}/`)).text()
  expect(home).toMatch(/^<!doctype html>\s*<html lang="en">/)
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(home)![1]!
  const asset = await fetch(`${base}${script}`)
  expect([asset.status, asset.headers.get('cache-control')]).toEqual([200, 'public, max-age=31536000, immutable'])
  expect(home).toContain('<title>Global Feed')
  const germanHome = await (await fetch(`${base}/de`)).text()
  expect(germanHome).toMatch(/<html lang="de">/)
  expect(germanHome).toContain('<title>Alle Artikel')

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
  expect(home).toContain('class="sidebar"')
  expect(home).not.toContain('class="selected-tag"')
  for (const tag of ['travel', 'food']) {
    const article = { title: `Guide ${tag}`, description: 'd', body: 'b', tagList: [tag] }
    expect((await fetch(`${base}/api/articles`, json({ article }, token))).ok).toBe(true)
  }
  for (const tag of ['travel', 'food', 'empty']) {
    const html = await (await fetch(`${base}/tag/${tag}`)).text()
    expect(html.match(/class="sidebar"/g)).toHaveLength(1)
    expect(html).toContain(`class="selected-tag">#${tag}</p>`)
    expect(html.match(/<h1>Guide \w+<\/h1>/g) ?? []).toEqual(tag === 'empty' ? [] : [`<h1>Guide ${tag}</h1>`])
  }
  const missing = await fetch(`${base}/tag/travel/missing`)
  expect(missing.status).toBe(404)
  expect(await missing.text()).not.toContain('class="sidebar"')
  const card = await fetch(`${base}/article/shipped/opengraph-image.png`)
  expect([card.status, card.headers.get('content-type')]).toEqual([200, 'image/png'])

  // An unchanged article list answers 304 to its ETag; a page is sent with gzip; a private page stays private.
  const list = await fetch(`${base}/api/articles`)
  const etag = list.headers.get('etag')!
  expect(etag).toMatch(/^W\/"/)
  const again = await fetch(`${base}/api/articles`, { headers: { 'if-none-match': etag } })
  expect([again.status, await again.text()]).toEqual([304, ''])
  await fetch(`${base}/api/articles`, json({ article: { title: 'Changed', description: 'd', body: 'b' } }, token))
  expect((await fetch(`${base}/api/articles`, { headers: { 'if-none-match': etag } })).status).toBe(200)
  const zipped = await fetch(`${base}/`, { headers: { 'accept-encoding': 'gzip' } })
  expect([zipped.headers.get('content-encoding'), (await zipped.text()).startsWith('<!doctype html>')]).toEqual([
    'gzip',
    true,
  ])
  // Delivery adds validators and encodings, never caching: a signed-in answer keeps the Cache-Control it was given.
  const signedIn = (encoding: string) =>
    fetch(`${base}/api/user`, { headers: { authorization: `Token ${token}`, 'accept-encoding': encoding } })
  const [plainUser, zippedUser] = await Promise.all([signedIn('identity'), signedIn('gzip')])
  expect(zippedUser.headers.get('cache-control')).toBe(plainUser.headers.get('cache-control'))
  expect(await zippedUser.json()).toEqual(await plainUser.json())
})

const welcomes = (log: string) => Array.from(log.matchAll(/mail to (\S+): Welcome to Conduit/g), (m) => m[1])
const pending = (file: string) => {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return db.prepare("SELECT attempts FROM sleek_jobs WHERE tag = 'SendWelcome'").all()
  } finally {
    db.close()
  }
}
const register = async (base: string, username: string) => {
  const user = { username, email: `${username}@x.io`, password: 'secret12' }
  const response = await fetch(`${base}/api/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user }),
  })
  expect((await response.json()).user.username).toBe(username)
  return user
}

it('serves Home and settles one welcome in the default process', async () => {
  const { start, db, cwd } = deployment()
  const web = start('index.js')
  const [, port] = await web.wait(/port: (\d+)/)
  const base = `http://127.0.0.1:${port}`
  expect((await fetch(base)).ok).toBe(true)
  await register(base, 'ada')
  await web.wait(/mail to ada@x.io: Welcome to Conduit/)
  await expect.poll(() => pending(db)).toEqual([])
  expect(welcomes(web.log())).toEqual(['ada@x.io'])
  const previews = path.join(cwd, 'data/mail')
  expect(
    readdirSync(previews).filter((file) =>
      readFileSync(path.join(previews, file), 'utf8').includes('Welcome to Conduit, ada'),
    ),
  ).toHaveLength(1)
}, 20_000)

it('restarts the built Worker between registrations without restarting web', { timeout: 45_000 }, async () => {
  const { start, db } = deployment()
  const web = start('index.js', { SLEEK_JOBS_WORKER: 'false' })
  const pid = web.child.pid
  const [, port] = await web.wait(/port: (\d+)/)
  const base = `http://127.0.0.1:${port}`
  const delivered: string[] = []
  for (const username of ['ada', 'ben']) {
    expect((await fetch(`${base}/healthz`)).ok).toBe(true)
    const { email, password } = await register(base, username)
    const login = await fetch(`${base}/_sleek/fn/IdentityApi.login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const cookie = login.headers.getSetCookie()[0]!.split(';')[0]!
    const home = await fetch(base, { headers: { cookie } })
    expect(await home.text()).toContain(`/profile/${username}`)
    const anonymous = await (await fetch(base)).text()
    const { transfer } = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(anonymous)![1]!)
    expect(transfer.loaders[JSON.stringify(['viewer', '/'])]).toBeNull()
    expect(anonymous).not.toMatch(/\b(ada|ben)\b|SendWelcome|Welcome to Conduit/)
    expect(pending(db)).toEqual([{ attempts: 0 }])
    await sleep(2100)
    expect(pending(db)).toEqual([{ attempts: 0 }])
    expect(welcomes(web.log())).toEqual([])
    const worker = start('worker.js', { PORT: port, SLEEK_JOBS_WORKER: 'false' })
    await worker.wait(/Worker ready/)
    await expect.poll(() => pending(db), { timeout: 5000 }).toEqual([])
    await sleep(1100)
    expect(await worker.stop()).toBe(0)
    expect(worker.log()).not.toContain('listening on')
    delivered.push(...welcomes(worker.log()))
    expect(delivered.at(-1)).toBe(email)
    expect([web.child.pid, web.child.exitCode]).toEqual([pid, null])
  }
  expect(delivered).toEqual(['ada@x.io', 'ben@x.io'])
})

it('uses one build for Mail, Metadata and Home links at each deployment', async () => {
  const hashes = assetHashes()
  const hidden = ['unused-runtime-marker', 'secret-runtime-marker', 'ignored.example']
  const assets = path.join(root, 'dist/client/assets')
  const checkPublic = (text: string) => {
    for (const value of hidden) expect(text.includes(value), value).toBe(false)
  }
  for (const file of readdirSync(assets)) checkPublic(readFileSync(path.join(assets, file), 'utf8'))
  for (const origin of ['https://build.example', 'https://east.example', 'https://west.example']) {
    const selected = origin !== 'https://build.example'
    const { start, cwd } = deployment()
    const web = start('index.js', {
      SLEEK_RUNTIME_PUBLIC: selected ? 'PUBLIC_CONDUIT_URL' : undefined,
      PUBLIC_CONDUIT_URL: selected ? origin : 'https://ignored.example',
      PUBLIC_UNUSED: hidden[0],
      CONDUIT_SECRET: hidden[1],
    })
    const [, port] = await web.wait(/port: (\d+)/)
    const base = `http://127.0.0.1:${port}`
    const rpc = async (id: string, input: unknown, cookie = '') => {
      const response = await fetch(`${base}/_sleek/fn/${id}`, {
        method: 'POST',
        headers: { origin: base, 'content-type': 'application/json', cookie },
        body: JSON.stringify(input),
      })
      expect((await response.json())._tag).toBe('Success')
      return response.headers.getSetCookie()[0]?.split(';')[0]
    }
    const email = 'ada@x.io'
    const ada = await rpc('IdentityApi.register', { username: 'ada', email, password: 'secret12' })
    await rpc('ArticlesApi.create', { title: 'River', description: 'd', body: 'b' }, ada)
    await rpc('IdentityApi.requestPasswordReset', { email })
    const previews = path.join(cwd, 'data/mail')
    await expect
      .poll(
        () =>
          existsSync(previews) &&
          readdirSync(previews).some((file) =>
            readFileSync(path.join(previews, file), 'utf8').includes(`${origin}/reset-password/`),
          ),
        { timeout: 10000 },
      )
      .toBe(true)
    const href = `${origin}/article/river`
    const response = await fetch(`${base}/article/river`, { headers: { 'x-forwarded-host': 'wrong.example' } })
    const article = await response.text()
    expect(article).not.toContain('data-sleek-swap')
    const streamed = await fetch(`${base}/article/river/stream`, { headers: { 'x-forwarded-host': 'wrong.example' } })
    const body = await streamed.text()
    expect(streamed.status).toBe(200)
    expect(body).toContain('data-sleek-swap')
    const scripts = [...body.matchAll(/<script>(.*?)<\/script>/gs)].map((m) => m[1]!)
    const { streamScript } = await import('@sleekstack/ui')
    expect(scripts).toEqual([streamScript])
    const digest = createHash('sha256').update(scripts[0]!).digest('base64')
    expect(response.headers.get('content-security-policy')).toContain(`script-src 'self' 'sha256-${digest}'`)
    expect(streamed.headers.get('content-security-policy')).toContain(`script-src 'self' 'sha256-${digest}'`)
    for (const html of [article, body]) {
      expect(html).toContain(`<link rel="canonical" href="${href}">`)
      expect(html).toContain(`<meta property="og:url" content="${href}">`)
      expect(html).toContain(`<meta property="og:image" content="${href}/opengraph-image.png">`)
      checkPublic(html)
    }
    const ben = await rpc('IdentityApi.register', { username: 'ben', email: 'ben@x.io', password: 'secret12' })
    expect(ada && ben).toBeTruthy()
    const html = await (await fetch(base)).text()
    for (const body of [
      html,
      ...(await Promise.all([ada!, ben!].map(async (cookie) => (await fetch(base, { headers: { cookie } })).text()))),
    ]) {
      checkPublic(body)
      checkPublic(JSON.stringify(JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(body)![1]!)))
      const data = /data-sleek-public>(.*?)<\/script>/s.exec(body)?.[1]
      expect(data ? JSON.parse(data) : null).toEqual(selected ? { PUBLIC_CONDUIT_URL: origin } : null)
    }
    const request = globalThis.fetch
    const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: origin, html } })
    try {
      layOutRows()
      window.scrollTo = vi.fn() as never
      expect(document.querySelectorAll('[data-sleek-public]')).toHaveLength(selected ? 1 : 0)
      const responses: string[] = []
      vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
        const url = new URL(input, origin)
        const headers = new Headers(init?.headers)
        headers.set('origin', base)
        const response = await request(base + url.pathname + url.search, { ...init, headers })
        responses.push(await response.clone().text())
        return response
      })
      const entry = document.querySelector('script[type=module]')!.getAttribute('src')!
      // Route chunks import the same entry. Start a fresh module graph for each document.
      vi.resetModules()
      await import(/* @vite-ignore */ path.join(root, 'dist/client', entry))
      // The server link exists before the router listens. Hydration removes the Loader payload.
      await vi.waitFor(() => expect(document.querySelector('#app > [data-sleek-hydrate]')).toBeNull(), {
        timeout: 5000,
      })
      document.querySelector<HTMLAnchorElement>('a[href="/article/river"]')!.click()
      await vi.waitFor(() => expect(document.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(href), {
        timeout: 5000,
      })
      expect(location.href).toBe(href)
      expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(href)
      expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
        `${href}/opengraph-image.png`,
      )
      expect(responses.length).toBeGreaterThan(0)
      responses.forEach(checkPublic)
    } finally {
      vi.unstubAllGlobals()
      await browser.teardown(globalThis)
    }
    await web.stop()
    expect(assetHashes()).toEqual(hashes)
  }
}, 60000)

it.each([
  ['index.js', 'CONDUIT_SECRET', 'https://east.example'],
  ['index.js', 'PUBLIC_CONDUIT_URL', undefined],
  ['index.js', 'PUBLIC_CONDUIT_URL', 'https://private-marker@east.example'],
  ['worker.js', 'PUBLIC_CONDUIT_URL', 'https://private-marker@east.example'],
  ['index.js', 'PUBLIC_CONDUIT_URL', 'https://east.example', 'https://private-marker.example'],
] as const)(
  'rejects invalid %s selection %s before services start',
  async (entry, key, value, pin?: string) => {
    const { start, db, cwd } = deployment()
    const child = start(entry, {
      SLEEK_RUNTIME_PUBLIC: key,
      PUBLIC_CONDUIT_URL: value,
      SLEEK_PUBLIC_ORIGIN: pin,
      CONDUIT_SECRET: 'secret-marker',
    })
    await child.wait(/CONDUIT_SECRET|PUBLIC_CONDUIT_URL|listening on|Worker ready/)
    expect(child.log()).not.toMatch(/listening on|Worker ready/)
    expect(await child.closed).toBe(1)
    expect(child.log()).toContain(key)
    expect(child.log()).not.toMatch(/secret-marker|private-marker|east.example|mail to /)
    expect(existsSync(db) || existsSync(path.join(cwd, 'data/mail'))).toBe(false)
  },
  15000,
)

const brokerUrl = process.env.CONDUIT_TEST_REALTIME_POSTGRES_URL

const bellDeployment = async (interruptListener = false) => {
  const { start, db, cwd } = deployment()
  const preload = path.join(cwd, 'trace.cjs')
  writeFileSync(
    preload,
    `const role = process.argv[1].endsWith('worker.js') ? 'worker' : 'web'
    require('node:diagnostics_channel').subscribe('sleekstack.realtime', ({ channel, event }) => {
      require('node:fs').appendFileSync(role, channel + ' ' + event + '\\n')
    })`,
  )
  const settings = {
    CONDUIT_REALTIME_POSTGRES_URL: brokerUrl,
    SLEEK_JOBS_WORKER: 'false',
    NODE_OPTIONS: '--require ./trace.cjs',
  }
  if (interruptListener) cpSync(path.join(__dirname, 'bell-listener.cjs'), path.join(cwd, 'listener.cjs'))
  const web = start('index.js', {
    ...settings,
    NODE_OPTIONS: settings.NODE_OPTIONS + (interruptListener ? ' --require ./listener.cjs' : ''),
  })
  const [, port] = await web.wait(/port: (\d+)/)
  const base = `http://127.0.0.1:${port}`
  expect((await fetch(`${base}/healthz`)).ok).toBe(true)
  const rpc = (method: string, input: unknown, cookie = '', api = 'IdentityApi') =>
    fetch(`${base}/_sleek/fn/${api}.${method}`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json', cookie },
      body: JSON.stringify(input),
    })
  const account = async (username: string) => {
    const response = await rpc('register', { username, email: `${username}@x.io`, password: 'secret12' })
    expect((await response.json())._tag).toBe('Success')
    return response.headers.getSetCookie()[0]!.split(';')[0]!
  }
  const ada = await account('ada')
  const ben = await account('ben')
  const sql = new DatabaseSync(db)
  cleanup.push(() => sql.close())
  const id = (name: string) => String(sql.prepare('SELECT id FROM users WHERE username = ?').get(name)!.id)
  const a = id('ada'),
    b = id('ben')
  const seed = sql.prepare(`INSERT INTO sleek_notifications (recipient, kind, text, url, created_at, read_at)
    VALUES (?, 'seed', 'private', '/private', ?, NULL)`)
  for (const recipient of [a, b, b, b]) seed.run(recipient, new Date().toISOString())
  expect(pending(db)).toHaveLength(2)
  const worker = start('worker.js', settings)
  await worker.wait(/Worker ready/)
  await expect.poll(() => pending(db), { timeout: 5000 }).toEqual([])
  const url = `${base}/live/notifications`
  const visitor = await fetch(url)
  expect([visitor.status, await visitor.text()]).toEqual([401, ''])
  const open = async (cookie: string, count: number) => {
    const frames = bellFrames(
      await fetch(cookie === ben ? `${url}?recipient=${a}&channel=notifications:${a}` : url, { headers: { cookie } }),
    )
    cleanup.push(frames.close)
    expect(await frames.next()).toBe(': open')
    expect(await frames.next()).toBe(`data: ${count}`)
    return frames
  }
  const trace = (recipient: string) =>
    readFileSync(path.join(cwd, 'web'), 'utf8')
      .split('\n')
      .filter((line) => line.startsWith(`notifications:${recipient} `))
      .map((line) => line.split(' ')[1]!)
  // LISTEN can finish before the first read, during it, or after it goes idle.
  const synchronized = (events: string[], count: number) => {
    const read = `read:${count}`
    return [
      `initial ready ${read} ${read} idle`,
      `initial ${read} ready ${read} idle`,
      `initial ${read} idle ready ${read} idle`,
    ].includes(events.join(' '))
  }
  return { cwd, web, worker, rpc, account, ada, ben, sql, a, b, open, trace, synchronized }
}

it.skipIf(!brokerUrl)(
  'delivers the Worker follow after both bell streams are synchronized',
  async () => {
    const { cwd, web, worker, rpc, ada, ben, sql, a, b, open, trace, synchronized } = await bellDeployment()
    const first = await open(ada, 1)
    const second = await open(ben, 3)
    const barrier = async () => {
      const before = trace(a),
        other = trace(b)
      expect(synchronized(before, 1), before.join(' ')).toBe(true)
      expect(synchronized(other, 3), other.join(' ')).toBe(true)
      return { before, other }
    }
    const { before, other } = await vi.waitFor(barrier, { timeout: 5000 })
    expect((await (await rpc('follow', { username: 'ada' }, ben)).json())._tag).toBe('Success')
    const unexpected = second.next().then((frame) => {
      throw new Error(`Unexpected Ben frame: ${frame}`)
    })
    expect(await Promise.race([first.next(), unexpected])).toBe('data: 2')
    expect(trace(a)).toEqual([...before, 'publication', 'read:2', 'idle'])
    await Promise.race([worker.wait(/mail to ada@x.io: ben followed you/), unexpected])
    expect(trace(b)).toEqual(other)
    expect(readFileSync(path.join(cwd, 'worker'), 'utf8')).toBe(`notifications:${a} published\n`)
    expect(
      readFileSync(path.join(cwd, 'web'), 'utf8')
        .split('\n')
        .filter((line) => line.endsWith(' listening')),
    ).toEqual(['sleek_realtime_v1 listening'])
    expect(web.log()).not.toMatch(/Worker ready|mail to /)
    const rows = sql
      .prepare(
        'SELECT id, recipient, kind, text, url, created_at, read_at FROM sleek_notifications WHERE read_at IS NULL ORDER BY id',
      )
      .all()
    expect(rows.map((row) => row.recipient)).toEqual([a, b, b, b, a])
    expect(rows.at(-1)).toEqual({
      id: expect.any(Number),
      recipient: a,
      kind: 'followed',
      text: 'ben followed you',
      url: '/profile/ben',
      created_at: expect.any(String),
      read_at: null,
    })
  },
  45000,
)

it.skipIf(!brokerUrl).each([
  ['browser', 2],
  ['browser', 0],
  ['broker', 2],
  ['broker', 0],
] as const)(
  'recovers the saved count after a %s outage (%i unread) and ignores stale publications',
  async (outage, expected) => {
    const { cwd, worker, rpc, account, ada, ben, sql, a, open, trace, synchronized } = await bellDeployment(
      outage === 'broker',
    )
    const cara = await account('cara')
    const original = sql
      .prepare('SELECT id FROM sleek_notifications WHERE recipient = ? AND read_at IS NULL')
      .get(a)!.id
    const unread = () =>
      sql.prepare('SELECT count(*) AS n FROM sleek_notifications WHERE recipient = ? AND read_at IS NULL').get(a)!.n
    const follow = async (cookie: string, name: string) => {
      expect((await (await rpc('follow', { username: 'ada' }, cookie)).json())._tag).toBe('Success')
      await worker.wait(new RegExp(`mail to ada@x.io: ${name} followed you`))
    }
    const markAllRead = async () => {
      expect((await (await rpc('markAllRead', undefined, ada, 'NotificationsApi')).json())._tag).toBe('Success')
    }
    let frames = await open(ada, 1)
    await vi.waitFor(() => expect(synchronized(trace(a), 1)).toBe(true), { timeout: 5000 })
    const before = trace(a)
    const hold = path.join(cwd, 'hold-listen')
    if (outage === 'browser') {
      await frames.close()
    } else {
      writeFileSync(hold, '')
      await expect.poll(() => existsSync(path.join(cwd, 'listen-held')), { timeout: 5000 }).toBe(true)
    }

    await follow(ben, 'ben')
    await follow(cara, 'cara')
    expect(unread()).toBe(3)
    expect(readFileSync(path.join(cwd, 'worker'), 'utf8')).toBe(`notifications:${a} published\n`.repeat(2))
    if (expected === 0) {
      await markAllRead()
    } else {
      const update = sql.prepare(
        'UPDATE sleek_notifications SET read_at = ? WHERE id = ? AND recipient = ? AND read_at IS NULL',
      )
      expect(update.run(new Date().toISOString(), original, a).changes).toBe(1)
    }
    const saved = unread()
    expect(saved).toBe(expected)
    const missed = expected === 0 ? [...before, 'published'] : before
    expect(trace(a)).toEqual(missed)
    if (outage === 'browser') {
      frames = await open(ada, expected)
      await vi.waitFor(() => expect(synchronized(trace(a).slice(missed.length), expected)).toBe(true), {
        timeout: 5000,
      })
    } else {
      rmSync(hold)
      expect(await frames.next()).toBe(`data: ${saved}`)
      expect(trace(a)).toEqual([...missed, 'ready', `read:${saved}`, 'idle'])
    }

    // Wait for each stale value to cause its own read, then use a real change
    // as a stream fence: any queued stale or duplicate frame must arrive first.
    for (const value of [3, 3, expected]) {
      const prior = trace(a)
      await Effect.runPromise(
        publish(`notifications:${a}`, value).pipe(Effect.provide(postgresRealtime({ url: Redacted.make(brokerUrl!) }))),
      )
      await expect.poll(() => trace(a), { timeout: 5000 }).toEqual([...prior, 'publication', `read:${saved}`, 'idle'])
    }
    if (expected === 0) await follow(await account('dana'), 'dana')
    else await markAllRead()
    expect(await frames.next()).toBe(`data: ${expected === 0 ? 1 : 0}`)
  },
  45000,
)

it('keeps broker code and service secrets out of the built client', () => {
  const dir = path.join(root, 'dist/client')
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(js|html|map)$/.test(file)) continue
    const contents = readFileSync(path.join(dir, file), 'utf8')
    for (const value of ['s3cret', brokerUrl, 'sleek_realtime_v1', '@effect/sql-pg', 'CONDUIT_REALTIME_POSTGRES_URL']) {
      if (value) expect(contents.includes(value), file).toBe(false)
    }
  }
})

it('exits nonzero without exposing configuration when Worker startup fails', async () => {
  const worker = deployment().start('worker.js', { CONDUIT_SECRET: undefined })
  await worker.wait(/Worker failed/)
  expect(await worker.closed).toBe(1)
  expect(worker.log()).not.toMatch(/CONDUIT_SECRET|Worker ready/)
}, 15_000)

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

it(
  'regenerates both references after revising and removing just the GET description',
  { timeout: 360_000 },
  async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'conduit-openapi-'))
    try {
      for (const file of readdirSync(root)) {
        if (
          file.startsWith('.') ||
          ['data', 'dist', 'node_modules', 'test'].includes(file) ||
          file.endsWith('.gen.d.ts')
        )
          continue
        cpSync(path.join(root, file), path.join(dir, file), { recursive: true })
      }
      symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir')
      const config = JSON.parse(readFileSync(path.join(root, 'tsconfig.json'), 'utf8'))
      config.extends = path.resolve(root, config.extends)
      writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify(config))
      // The detail route's `retrieve` method holds the GET summary.
      const route = path.join(dir, 'app/api/articles/[slug]/route.ts')
      const original = readFileSync(route, 'utf8')
      let previous: any
      for (const summary of ['Revised <read>.', '']) {
        writeFileSync(
          route,
          original.replace(/\/\*\* The article at .*?\*\//, summary ? `/** ${summary} @remarks hidden */` : ''),
        )
        const vite = await createServer({
          root: dir,
          logLevel: 'error',
          server: { middlewareMode: true, hmr: false, watch: null },
          optimizeDeps: { noDiscovery: true },
        })
        const get = async (name: string) => {
          const route = await vite.ssrLoadModule(`/app/api/${name}/route.ts`)
          return Effect.runPromise<Response, never>(route.default.run('GET')({}))
        }
        let doc, html
        try {
          doc = await (await get('openapi.json')).json()
          html = await (await get('docs')).text()
        } finally {
          await vite.close()
        }
        const op = doc.paths['/api/articles/{slug}'].get
        expect(op.summary).toBe(summary || undefined)
        expect(op.responses).toHaveProperty('404')
        expect(html).not.toMatch(/<script|@remarks hidden|The article at `slug`/)
        expect(html.includes('Revised &lt;read&gt;.')).toBe(Boolean(summary))
        if (previous) {
          delete previous.paths['/api/articles/{slug}'].get.summary
          expect(doc).toEqual(previous)
        }
        previous = doc
        const { base, server } = await standalone(dir)
        expect(await (await fetch(`${base}/api/openapi.json`)).json()).toEqual(doc)
        expect(await (await fetch(`${base}/api/docs`)).text()).toBe(html)
        await server.stop()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
