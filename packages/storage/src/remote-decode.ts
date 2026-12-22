import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { sniff } from './upload.js'

// libvips can report only the first frame of an animated PNG.
const animatedPng = (data: Buffer) => {
  for (let offset = 8; offset + 12 <= data.length; offset += data.readUInt32BE(offset) + 12) {
    const type = data.toString('latin1', offset + 4, offset + 8)
    if (type === 'acTL') return true
    if (type === 'IDAT') return false
  }
  return false
}

const width = Number(process.argv[2])
const limitInputPixels = Number(process.argv[3])
const input = readFileSync(0)
try {
  const [type] = sniff(input)
  if (!type.startsWith('image/')) throw new Error('Unsupported image')
  const image = sharp(input, { limitInputPixels, failOn: 'warning' })
  const meta = await image.metadata()
  if (
    `image/${meta.format}` !== type ||
    (meta.pages ?? 1) !== 1 ||
    !meta.width ||
    !meta.height ||
    meta.width * meta.height > limitInputPixels ||
    (meta.format === 'png' && animatedPng(input))
  ) {
    process.exitCode = 2
  } else {
    const bytes = await image.rotate().resize({ width, withoutEnlargement: true }).webp().toBuffer()
    process.stdout.write(bytes)
  }
} catch {
  process.exitCode = 2
}
