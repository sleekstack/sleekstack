import { describe, expect, it } from 'vitest'
import { Layer } from 'effect'
import { Image, renderToString } from '../index'

const html = (image: ReturnType<typeof Image>) => renderToString(image, { layer: Layer.empty })

const sized = (src: string, width: number) => (src.startsWith('/uploads/') ? `${src}?w=${width}` : undefined)

describe('Image', () => {
  const props = { src: '/cover', alt: 'Blue', width: 600, height: 300, class: 'cover', priority: true }
  const responsive = {
    sizes: '100vw',
    widths: [800, 400, 400, 900],
    url: (src: string, w: number, f: string) => `${src}/${w}.${f}`,
  }
  it('orders and clamps both formats before asking for URLs', async () => {
    const calls: number[] = []
    const markup = await html(
      Image({
        ...props,
        responsive: {
          ...responsive,
          url: (src, w, f) => {
            calls.push(w)
            return responsive.url(src, w, f)
          },
        },
      }),
    )
    expect(calls.sort()).toEqual([400, 400, 600, 600])
    expect(markup).toMatch(/^<picture><source [^>]+><img [^>]+><\/picture>$/)
    expect(markup).toContain('type="image/avif"')
    expect(markup.match(/sizes="100vw"/g)).toHaveLength(2)
    for (const f of ['avif', 'webp']) expect(markup).toContain(`srcset="/cover/400.${f} 400w, /cover/600.${f} 600w"`)
    for (const attr of [
      'alt="Blue"',
      'class="cover"',
      'src="/cover/400.webp"',
      'width="600"',
      'height="300"',
      'loading="eager"',
      'decoding="async"',
      'fetchpriority="high"',
    ])
      expect(markup.split('<img')[1]).toContain(attr)
  })
  it('rejects empty sizes and invalid targets', () => {
    for (const widths of [[], [0], [-1], [1.2], [NaN], [Infinity]])
      expect(() => Image({ ...props, responsive: { ...responsive, widths } })).toThrow()
    expect(() => Image({ ...props, responsive: { ...responsive, sizes: '  ' } })).toThrow()
  })
  it('reserves its size, loads lazily, and gives 1x and 2x sources when its file can be resized', async () => {
    expect(await html(Image({ src: '/uploads/a.png', alt: '', width: 32, height: 32, sized, class: 'pic' }))).toBe(
      '<img alt="" class="pic" src="/uploads/a.png?w=32" width="32" height="32" srcset="/uploads/a.png?w=32 1x, /uploads/a.png?w=64 2x" loading="lazy" decoding="async">',
    )
  })

  it('a file it cannot resize is used as it is; priority loads it at once and first', async () => {
    expect(
      await html(Image({ src: 'https://x.test/a.png', alt: 'A', width: 10, height: 5, sized, priority: true })),
    ).toBe(
      '<img alt="A" src="https://x.test/a.png" width="10" height="5" loading="eager" decoding="async" fetchpriority="high">',
    )
  })
})
