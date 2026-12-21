import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Effect, Layer } from 'effect'
import { s3Storage } from './s3.js'
import type { Storage, StorageOptions } from './storage.js'

const xml = (status: number, body: string) => ({ status, body: `<?xml version="1.0" encoding="UTF-8"?>${body}` })

/**
 * `s3Storage` against a fake S3 service on a loopback port, empty when built and stopped with its Layer: the fake for
 * testing an app on the S3 driver. It speaks the path-style GetObject, PutObject and DeleteObjects calls the driver
 * makes, over real HTTP through the SDK, and checks no signature.
 */
export const fakeS3Storage = (options: StorageOptions = { publicPath: '/uploads' }): Layer.Layer<Storage> =>
  Layer.unwrap(
    Effect.map(
      Effect.acquireRelease(
        Effect.promise(async () => {
          const objects = new Map<string, Uint8Array>()
          const server = createServer(async (request, response) => {
            const chunks: Buffer[] = []
            for await (const chunk of request) chunks.push(chunk as Buffer)
            const url = new URL(request.url!, 'http://s3')
            const key = decodeURIComponent(url.pathname.split('/').slice(2).join('/'))
            const answer = (() => {
              if (request.method === 'PUT') {
                objects.set(key, Buffer.concat(chunks))
                return { status: 200, body: '' }
              }
              if (request.method === 'GET')
                return objects.has(key)
                  ? { status: 200, body: objects.get(key)! }
                  : xml(404, '<Error><Code>NoSuchKey</Code></Error>')
              if (request.method === 'POST' && url.searchParams.has('delete')) {
                for (const [, k] of Buffer.concat(chunks)
                  .toString()
                  .matchAll(/<Key>([^<]*)<\/Key>/g))
                  objects.delete(k!)
                return xml(200, '<DeleteResult/>')
              }
              return xml(405, '<Error><Code>MethodNotAllowed</Code></Error>')
            })()
            response.writeHead(answer.status).end(answer.body)
          })
          await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
          return server
        }),
        (server) => Effect.promise(() => new Promise((closed) => server.close(closed).closeAllConnections())),
      ),
      (server) =>
        s3Storage({
          ...options,
          bucket: 'test',
          client: {
            endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
            region: 'us-east-1',
            forcePathStyle: true,
            credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
          },
        }),
    ),
  )
