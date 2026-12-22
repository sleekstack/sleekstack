import sharp from 'sharp'
import { expect } from 'vitest'

export const checkTouchIcons = async (base: string, svg: Buffer) => {
  const get = (href: string) => fetch(new URL(href, base))
  const html = await (await fetch(base, { headers: { accept: 'text/html' } })).text()
  expect(html).toContain('rel="icon" href="/icon.svg"')
  expect(html).toContain('rel="manifest" href="/manifest.webmanifest"')
  expect(Buffer.from(await (await get('/icon.svg')).arrayBuffer()).equals(svg)).toBe(true)
  expect((await (await get('/manifest.webmanifest')).json()).icons).toMatchObject([{ src: '/icon.svg' }])
  const links = html.split('</head>')[0]!.match(/<link [^>]*rel="apple-touch-icon"[^>]*>/g) ?? []
  expect(links).toHaveLength(2)
  return Promise.all(
    [152, 180].map(async (size) => {
      const link = links.find((item) => item.includes(`sizes="${size}x${size}"`))!
      expect(link).toContain('type="image/png"')
      const href = /href="([^"]+)"/.exec(link)![1]!
      expect(href).toMatch(new RegExp(`^/_sleek/touch-${size}-[a-f0-9]+\\.png$`))
      const response = await get(href)
      expect([response.status, response.headers.get('content-type')]).toEqual([200, 'image/png'])
      const image = sharp(Buffer.from(await response.arrayBuffer()))
      expect(await image.metadata()).toMatchObject({ format: 'png', width: size, height: size })
      const pixels = await image.ensureAlpha().raw().toBuffer()
      const reference = await sharp(svg, { density: (72 * size) / 64 })
        .resize(size, size)
        .ensureAlpha()
        .raw()
        .toBuffer()
      expect(pixels.equals(reference)).toBe(true)
      return href
    }),
  )
}
