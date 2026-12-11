import { describe, expect, it } from 'vitest'
import { Layer } from 'effect'
import { Image, renderToString } from '../index'

const html = (image: ReturnType<typeof Image>) => renderToString(image, { layer: Layer.empty })

const sized = (src: string, width: number) => (src.startsWith('/uploads/') ? `${src}?w=${width}` : undefined)

describe('Image', () => {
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
