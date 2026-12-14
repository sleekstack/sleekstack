import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { streamScript, streamScriptHash } from '@sleekstack/ui'
import { expect, it } from 'vitest'

it(
  'streams cold Home and travel through the built document and replays each under CSP',
  { timeout: 180_000 },
  async ({ onTestFinished }) => {
    const root = resolve(__dirname, '..')
    const cwd = mkdtempSync(join(tmpdir(), 'conduit-stream-'))
    onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
    for (const file of readdirSync(root)) {
      if (file.startsWith('.') || ['data', 'dist', 'node_modules', 'test'].includes(file) || file.endsWith('.gen.d.ts'))
        continue
      cpSync(join(root, file), join(cwd, file), { recursive: true })
    }
    symlinkSync(join(root, 'node_modules'), join(cwd, 'node_modules'), 'dir')
    const config = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'))
    config.extends = resolve(root, config.extends)
    writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify(config))
    // Hold the real Loader in the child process until the parent reads the shell.
    appendFileSync(
      join(cwd, 'app/_home.tsx'),
      `
    if (import.meta.env.SSR) for (const {first} of [globalArticles, tagArticles]) {
      const wait = Effect.promise(() => new Promise<void>(resolve => {
        process.once('message', () => resolve())
        process.send?.('feed')
      }))
      Object.assign(first, { load: Effect.andThen(wait, first.load) })
    }
  `,
    )
    execFileSync(join(root, 'node_modules/.bin/sleekstack'), ['build'], {
      cwd,
      timeout: 150_000,
      env: { ...process.env, PUBLIC_CONDUIT_URL: 'https://build.example' },
    })
    const child = fork(join(cwd, 'dist/server/index.js'), [], {
      cwd,
      silent: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '0',
        CONDUIT_SECRET: 'test-secret',
        CONDUIT_DB: join(cwd, 'test.db'),
      },
    })
    onTestFinished(async () => {
      if (child.exitCode !== null) return
      const closed = once(child, 'close')
      child.kill('SIGKILL')
      await closed
    })
    let output = ''
    for (const stream of [child.stdout!, child.stderr!])
      stream.on('data', (chunk) => {
        output += chunk
      })
    let loads = 0
    child.on('message', (message) => {
      if (message === 'feed') loads++
    })
    await expect.poll(() => output, { timeout: 10000 }).toMatch(/port: (\d+)/)
    const origin = `http://127.0.0.1:${/port: (\d+)/.exec(output)![1]}`
    const rpc = async (id: string, input: unknown, cookie = '') => {
      const response = await fetch(`${origin}/_sleek/fn/${id}`, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
      expect((await response.json())._tag).toBe('Success')
      return response.headers.getSetCookie()[0]?.split(';')[0]
    }
    const writer = await rpc('IdentityApi.register', { username: 'writer', email: 'writer@x.io', password: 'secret12' })
    await rpc('ArticlesApi.create', { title: 'River', description: 'd', body: 'b', tagList: ['travel'] }, writer)
    for (const [index, path] of ['/', '/tag/travel'].entries()) {
      const get = () => fetch(origin + path, { signal: AbortSignal.timeout(10000) })
      const cold = await get()
      const reader = cold.body!.pipeThrough(new TextDecoderStream()).getReader()
      let html = ''
      while (!html.includes('article-preview loading')) {
        const part = await reader.read()
        expect(part.done).toBe(false)
        html += part.value
      }
      expect(html).toContain('<div id="app">')
      expect(html).toContain('href="/login"')
      expect(html).not.toContain('River')
      await expect.poll(() => loads).toBe(index + 1)
      child.send('resume')
      while (true) {
        const part = await reader.read()
        if (part.done) break
        html += part.value
      }
      const warm = await get()
      expect(await warm.text()).toBe(html)
      expect(loads).toBe(index + 1)
      for (const res of [cold, warm]) expect(res.headers.get('content-security-policy')).toContain(streamScriptHash)
      expect(html).toContain(`<script>${streamScript}</script>`)
      for (const marker of ['<title>', '<meta name="description"', '<h1>River</h1>', 'data-sleek-hydrate>'])
        expect(html.split(marker)).toHaveLength(2)
    }
  },
)
