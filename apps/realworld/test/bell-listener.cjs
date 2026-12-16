// Loaded only in the isolated web child. Match the driver's complete query frame
// before TLS encryption, never a server PID or another connection in the pool.
const { existsSync, writeFileSync } = require('node:fs')
const { Socket } = require('node:net')
const write = Socket.prototype.write
let listener
Socket.prototype.write = function (frame, ...args) {
  const bytes = frame instanceof Uint8Array && Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength)
  if (bytes && bytes.includes('\0LISTEN "sleek_realtime_v1"\0')) {
    listener = this
    if (existsSync('hold-listen')) {
      this.cork()
      writeFileSync('listen-held', '')
      const retry = setInterval(() => {
        if (existsSync('hold-listen')) return
        clearInterval(retry)
        this.uncork()
      }, 10)
      retry.unref()
    }
  }
  return write.call(this, frame, ...args)
}

const disconnect = setInterval(() => {
  if (!listener || !existsSync('hold-listen')) return
  clearInterval(disconnect)
  listener.destroy()
}, 10)
disconnect.unref()
