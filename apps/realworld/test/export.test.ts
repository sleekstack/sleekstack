import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'

const { JSDOM }: { JSDOM: new (body: string) => { window: Window } } = createRequire(import.meta.url)('jsdom')

it(
  'releases two anonymous production snapshots, refuses draft assets and loses a race to Lake',
  { timeout: 180000 },
  async ({ onTestFinished }) => {
    const root = resolve(__dirname, '..')
    const cwd = mkdtempSync(join(tmpdir(), 'conduit-export-'))
    onTestFinished(() => rmSync(cwd, { recursive: true, force: true }))
    for (const name of readdirSync(root)) {
      if (name.startsWith('.') || ['data', 'dist', 'node_modules', 'test'].includes(name) || name.endsWith('.gen.d.ts'))
        continue
      cpSync(join(root, name), join(cwd, name), { recursive: true })
    }
    symlinkSync(join(root, 'node_modules'), join(cwd, 'node_modules'), 'dir')
    const config = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'))
    config.extends = resolve(root, config.extends)
    writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify(config))
    const origin = 'https://snapshot.example'
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LOG_LEVEL: 'off',
      NODE_ENV: 'production',
      SLEEK_JOBS_WORKER: 'false',
      CONDUIT_DB: join(cwd, 'data.db'),
      CONDUIT_UPLOADS: join(cwd, 'uploads'),
      CONDUIT_SECRET: 'test-only-export-secret',
      PUBLIC_CONDUIT_URL: origin,
    }
    const cli = join(root, 'node_modules/.bin/sleekstack')
    const index = join(cwd, 'index.html')
    writeFileSync(
      index,
      readFileSync(index, 'utf8').replace('</head>', '<link rel="stylesheet" href="/probe.css"></head>'),
    )
    writeFileSync(join(cwd, 'public/probe.css'), 'body{}')
    execFileSync(cli, ['build'], { cwd, env, timeout: 120000 })
    const paths = ['/', '/de', '/tag/travel', '/de/tag/travel']
    const run = (out: string, status = 0, selected = paths, site = origin) => {
      const result = spawnSync(cli, ['export', '--origin', site, '--out', out, ...selected], {
        cwd,
        env: {
          ...env,
          ...(out === 'race' && { NODE_OPTIONS: '--require ./race.cjs' }),
          ...(out === 'domain' && { SLEEK_RUNTIME_PUBLIC: 'PUBLIC_CONDUIT_DE_URL', PUBLIC_CONDUIT_DE_URL: site }),
        },
        encoding: 'utf8',
        timeout: 30000,
      })

      expect(result.status, result.stderr + result.stdout.slice(0, 600)).toBe(status)
      expect(result.stderr).not.toContain(env.CONDUIT_SECRET)
      if (status === 2) {
        expect(result.stdout).toBe('')
        return []
      }
      return JSON.parse(result.stdout).results as {
        path: string
        file?: string
        status: string
        reason?: string
        assets?: string[]
      }[]
    }
    run('wrong', 2, paths, 'https://wrong.example')
    expect(existsSync(join(cwd, 'wrong'))).toBe(false)
    const client = join(cwd, 'dist/client')
    const builtIndex = join(client, 'index.html')
    const template = readFileSync(builtIndex)
    writeFileSync(builtIndex, Buffer.concat([template, Buffer.from('other build')]))
    run('mismatch', 2)
    expect(existsSync(join(cwd, 'mismatch'))).toBe(false)
    writeFileSync(builtIndex, template)
    for (const name of readdirSync(join(client, 'assets')).filter((n) => n.endsWith('.js')))
      expect(readFileSync(join(client, 'assets', name), 'utf8')).not.toMatch(
        /node:fs|parse-srcset|postcss-value-parser|prepareExport|sleekstack\/src\/export/,
      )
    writeFileSync(
      join(cwd, 'seed.mjs'),
      `
    import {app} from './dist/server/export.js'
    import {readFileSync,writeFileSync} from 'node:fs'
    import assert from 'node:assert/strict'
    const origin=process.env.PUBLIC_CONDUIT_URL
    const rpc=async(id,input,cookie='')=>{
      const form=input instanceof FormData
      const res=await app.fetch(new Request(origin+'/_sleek/fn/'+id,{method:'POST',headers:{origin,cookie,...(!form&&{'content-type':'application/json'})},body:form?input:JSON.stringify(input)}))
      const result=await res.json()
      assert.equal(result._tag,'Success',JSON.stringify(result))
      return id==='IdentityApi.register'?res.headers.getSetCookie()[0].split(';')[0]:result.value
    }
    const register=username=>rpc('IdentityApi.register',{username,email:username+'@x.io',password:'secret12'})
    const post=(title,cookie)=>rpc('ArticlesApi.create',{title,description:'d',body:'b',tagList:['travel']},cookie)
    if(process.argv[2]==='lake')await post('Lake',JSON.parse(readFileSync('private.json')).writer)
    else {
      const writer=await register('writer'), ada=await register('ada'),ben=await register('ben')
      await post('River',writer)
      await rpc('ArticlesApi.favorite',{slug:'river'},ada)
      const ref=await rpc('DraftsApi.get',{target:'river'},writer)
      const data=new FormData()
      for(const key of ['articleId','target','revision'])data.set(key,ref[key])
      const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
      data.set('cover',new Blob([png],{type:'image/png'}),'private.png')
      const draft=await rpc('DraftsApi.replaceCover',data,writer)
      writeFileSync('private.json',JSON.stringify({writer,ada,ben,preview:draft.cover.previewUrl}))
    }
  `,
    )
    execFileSync(process.execPath, ['seed.mjs'], { cwd, env: { ...env, BUN_BE_BUN: '1' }, timeout: 20000 })
    const { writer, ada, ben, preview } = JSON.parse(readFileSync(join(cwd, 'private.json'), 'utf8'))
    expect(preview).toMatch(/^\/draft-covers\//)
    const key = preview.replace('/draft-covers/', 'article-images/')
    const secrets = [
      preview,
      key,
      readFileSync(join(cwd, 'uploads', key)),
      env.CONDUIT_SECRET,
      'ada@x.io',
      'ben@x.io',
      'writer@x.io',
      ...[writer, ada, ben].map((c) => c.split('=')[1]),
    ]
    const publicOnly = (bytes: Buffer) => {
      for (const secret of secrets) expect(bytes.includes(secret)).toBe(false)
    }
    const files = (dir: string) =>
      readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => readFileSync(join(f.parentPath, f.name)))
    const probe = join(client, 'probe.css')
    for (const suffix of ['', '?w=32']) {
      writeFileSync(probe, `a{background:url(${preview}${suffix})}`)
      expect(run('private', 1, ['/'])).toEqual([{ path: '/', status: 'incomplete', reason: 'private' }])
      expect(existsSync(join(cwd, 'private'))).toBe(false)
    }
    rmSync(probe)
    expect(run('missing', 1).map((r) => r.reason)).toEqual(paths.map(() => 'missing-asset'))
    expect(existsSync(join(cwd, 'missing'))).toBe(false)
    writeFileSync(probe, 'body{}')
    const mixed = run('mixed', 1, ['/', '/settings', '/article/river'])
    expect(mixed).toMatchObject([
      { status: 'complete' },
      { path: '/settings', status: 'unsupported', reason: 'guarded' },
      { path: '/article/river', status: 'unsupported', reason: 'unprepared' },
    ])
    expect(readdirSync(join(cwd, 'mixed')).sort()).toEqual(['_assets', 'index.html'])
    const verify = async (name: string, lake: boolean) => {
      const report = run(name)
      expect(report.map((r) => r.path)).toEqual(paths)
      publicOnly(Buffer.from(JSON.stringify(report)))
      const dir = join(cwd, name)
      files(dir).forEach(publicOnly)
      const host = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', dir], {
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      try {
        const [line] = await once(host.stdout, 'data')
        const url = 'http://127.0.0.1:' + /port (\d+)/.exec(String(line))![1]
        for (const item of report) {
          expect(item.status).toBe('complete')
          for (const file of item.assets!) expect((await fetch(url + '/' + file)).status).toBe(200)
          for (const cookie of ['', ada, ben]) {
            const response = await fetch(url + item.path, { headers: { cookie } })
            expect(response.status).toBe(200)
            const body = await response.text()
            const dom = new JSDOM(body)
            const doc = dom.window.document
            const de = item.path.startsWith('/de')
            expect(doc.documentElement.lang).toBe(de ? 'de' : 'en')
            expect(doc.title).toContain(de ? 'Alle Artikel' : 'Global Feed')
            expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(origin + item.path)
            expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(origin + item.path)
            expect(
              doc.querySelector(
                'script:not([type="application/json"]),link[rel=modulepreload],.article-preview.loading,form[action="/language"]',
              ),
            ).toBeNull()
            expect(doc.querySelector('a[href$="/login"]')).toBeTruthy()
            expect(doc.querySelector('a[href$="/article/river"]')).toBeTruthy()
            expect(!!doc.querySelector('a[href$="/article/lake"]')).toBe(lake)
            const loaders = JSON.parse(doc.querySelector('[data-sleek-hydrate]')!.textContent!).transfer.loaders
            const neutral = item.path.replace(/^\/de(?=\/|$)/, '') || '/'
            expect(loaders[JSON.stringify(['viewer', neutral])]).toBeNull()
            expect(doc.querySelector('.article-preview a.btn-outline-primary[href$="/login"]')).toBeTruthy()
            expect(JSON.stringify(loaders)).toContain('"favorited":false')
            expect(JSON.stringify(loaders)).not.toContain('"favorited":true')
            expect(body).not.toMatch(/\/profile\/(ada|ben)/)
            if (!cookie) {
              const home = de ? '/de/' : '/'
              expect(doc.querySelector('.navbar-brand')?.getAttribute('href')).toBe(home)
              expect(doc.querySelector(`a[href="${home}tag/travel/"]`)).toBeTruthy()
              for (const el of doc.querySelectorAll(
                'link[rel~=stylesheet],link[rel~=preload],link[rel~=icon],link[rel=apple-touch-icon],link[rel=manifest],img',
              )) {
                const href = el.getAttribute('href') ?? el.getAttribute('src')!
                if (href.startsWith('/')) expect(item.assets).toContain(href.slice(1))
              }
              const other = de ? item.path.slice(3) || '/' : '/de' + (item.path === '/' ? '' : item.path)
              const link = doc.querySelector('footer a[lang]')!.getAttribute('href')!
              expect(link).toBe(other === '/' ? '/' : other + '/')
              expect((await fetch(url + link)).status).toBe(200)
            }
            dom.window.close()
          }
        }
      } finally {
        host.kill()
        await once(host, 'close')
      }
    }
    run('domain', 0, ['/tag/travel'], 'https://de.example')
    const german = readFileSync(join(cwd, 'domain/tag/travel/index.html'), 'utf8')
    expect(german).toContain('lang="de"')
    expect(german).toContain('https://de.example/tag/travel')
    expect(german).not.toContain('data-sleek-public')
    await verify('one', false)
    const before = files(join(cwd, 'one'))
    run('one', 2)
    writeFileSync(
      join(cwd, 'race.cjs'),
      `
    const fs=require('node:fs'), write=fs.writeFileSync
    const assert=require('node:assert/strict')
    const {writer,ada,ben,preview}=JSON.parse(fs.readFileSync('private.json'))
    const key=preview.replace('/draft-covers/','article-images/')
    const secrets=[preview,key,fs.readFileSync('uploads/'+key),process.env.CONDUIT_SECRET,...[writer,ada,ben].map(c=>c.split('=')[1])]
    let fired=false
    fs.writeFileSync=function(file,...args){
      if(String(file).includes('.snapshot-'))for(const secret of secrets)assert(!Buffer.from(args[0]).includes(secret))
      const result=write(file,...args)
      if(!fired&&String(file).includes('.snapshot-')&&String(file).endsWith('index.html')){
        fired=true
        require('node:child_process').execFileSync(process.execPath,['seed.mjs','lake'],{env:{...process.env,NODE_OPTIONS:''},timeout:15000})
      }
      return result
    }
    require('node:module').syncBuiltinESMExports()
  `,
    )
    expect(run('race', 1).map((r) => r.reason)).toEqual(paths.map(() => 'invalidated'))
    expect(existsSync(join(cwd, 'race'))).toBe(false)
    expect(readdirSync(cwd).some((n) => n.startsWith('.snapshot-'))).toBe(false)
    expect(files(join(cwd, 'one'))).toEqual(before)
    await verify('two', true)
  },
)
