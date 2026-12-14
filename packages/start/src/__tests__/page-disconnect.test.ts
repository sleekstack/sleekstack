import { createServer } from 'node:http'
import { once } from 'node:events'
import { expect, it, vi } from 'vitest'
import { inDocument, send } from '../node'

const wrap = (source: ReadableStream<Uint8Array>) =>
  inDocument(new Response(source, { headers: { 'x-sleek-head': '' } }), '<head></head><div id="app"></div>')

it('forwards cancellation during a pending document read and releases the reader', async () => {
  const cancel = vi.fn()
  const source = new ReadableStream<Uint8Array>({ cancel })
  const reader = wrap(source).body!.getReader()
  await reader.read()
  const pending = reader.read()
  await reader.cancel('left')
  expect((await pending).done).toBe(true)
  expect(cancel).toHaveBeenCalledWith('left')
  expect(source.locked).toBe(false)
})

it('cancels the page when the socket closes after the document starts', async () => {
  const cancel = vi.fn()
  const server = createServer((_, res) => send(wrap(new ReadableStream({ cancel })), res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('missing port')
    const abort = new AbortController()
    const response = await fetch(`http://127.0.0.1:${address.port}`, { signal: abort.signal })
    await response.body!.getReader().read()
    abort.abort()
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce())
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
