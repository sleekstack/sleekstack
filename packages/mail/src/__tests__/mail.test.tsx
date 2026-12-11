import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Effect, Logger, Redacted } from 'effect'
import { describe, expect, it } from 'vitest'
import { logMailer, memoryMailer, send, SentMail, smtpMailer } from '../index'

const Welcome = (props: { name: string }) => (
  <div>
    <h1>Welcome, {props.name} & co</h1>
    <p>
      Read <a href="https://conduit.test/">the feed</a>.
    </p>
  </div>
)

const mail = { to: 'ann@x.io', subject: 'Welcome', body: <Welcome name="ann" /> }
const from = 'Conduit <no-reply@conduit.test>'

describe('mail', () => {
  it('renders the JSX body to HTML with a plain-text copy, kept by the memory mailer', async () => {
    const [message] = await Effect.runPromise(
      Effect.zipRight(send(mail), SentMail).pipe(Effect.provide(memoryMailer({ from }))),
    )
    expect(message).toMatchObject({ from, to: ['ann@x.io'], subject: 'Welcome' })
    expect(message!.html).toContain('<h1>Welcome, ann &amp; co</h1>')
    expect(message!.text).toBe('Welcome, ann & co\nRead the feed (https://conduit.test/).')
  })

  it('the log mailer writes a preview to open in a browser', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'mail-'))
    const lines: string[] = []
    const logger = Logger.replace(
      Logger.defaultLogger,
      Logger.make(({ message }) => lines.push(String(message))),
    )
    await Effect.runPromise(send(mail).pipe(Effect.provide(logMailer({ from, previews: dir })), Effect.provide(logger)))
    const [file] = readdirSync(dir)
    expect(readFileSync(path.join(dir, file!), 'utf8')).toContain('Welcome, ann')
    expect(lines).toEqual([expect.stringMatching(/^mail to ann@x\.io: Welcome \(preview: .+\.html\)$/)])
  })

  it('the SMTP mailer speaks SMTP to the server', async () => {
    let data = ''
    const server = createServer((socket) => {
      let inData = false
      socket.write('220 fake ESMTP\r\n')
      socket.on('data', (chunk) => {
        for (const line of chunk.toString().split('\r\n').filter(Boolean)) {
          if (inData) {
            data += `${line}\n`
            if (line === '.') ((inData = false), socket.write('250 queued\r\n'))
          } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250 fake\r\n')
          else if (/^DATA/i.test(line)) ((inData = true), socket.write('354 go\r\n'))
          else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n')
          else socket.write('250 ok\r\n')
        }
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const url = Redacted.make(`smtp://127.0.0.1:${(server.address() as AddressInfo).port}?ignoreTLS=true`)
    try {
      await Effect.runPromise(Effect.scoped(send(mail).pipe(Effect.provide(smtpMailer({ from, url })))))
      expect(data).toContain('Subject: Welcome')
      expect(data).toContain('To: ann@x.io')
    } finally {
      server.close()
    }
  })
})
