import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqlite } from '@sleekstack/db'
import { Effect, ManagedRuntime } from 'effect'
import { expect, it, vi } from 'vitest'
import { databaseStore, memoryStore } from '../index'

it.each(['memory', 'sqlite'])('publishes only matching generations, not write sequences: %s', async (kind) => {
  const dir = mkdtempSync(join(tmpdir(), 'export-'))
  const connect = () => ManagedRuntime.make(sqlite({ filename: join(dir, 'test.db') }))
  const left = connect(),
    right = connect()
  try {
    const source = kind === 'memory' ? memoryStore() : await left.runPromise(databaseStore)
    const writer = kind === 'memory' ? source : await right.runPromise(databaseStore)
    const versions = source.pageVersions!
    const publish = versions.publish!
    const rename = vi.fn(() => true)
    const read = async (path: string) =>
      (await Effect.runPromise(versions.read(path, ['page', 'page:' + path]))).revision
    const pair = [await read('/z'), await read('/')]
    await Effect.runPromise(versions.commit('/', pair[1]!, { value: 'later', hardUntil: Date.now() + 60000 }))
    expect(await Effect.runPromise(publish(pair, () => false))).toBe('write-failed')
    expect(await Effect.runPromise(publish(pair, rename))).toEqual([])
    await Effect.runPromise(writer.invalidate('page:/'))
    expect(await Effect.runPromise(publish(pair, rename))).toEqual(['page:/'])
    await Effect.runPromise(writer.invalidate('page'))
    expect(await Effect.runPromise(publish(pair, rename))).toEqual(['page:/z', 'page:/'])
    expect(rename).toHaveBeenCalledOnce()
  } finally {
    await Promise.all([left.dispose(), right.dispose()])
    rmSync(dir, { recursive: true, force: true })
  }
})
