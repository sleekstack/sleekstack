import { type JSX, jsx } from './jsx-runtime.js'

interface Responsive {
  readonly sizes: string
  readonly widths: readonly number[]
  readonly url: (src: string, width: number, format: 'avif' | 'webp') => string
}

/** Reserve the displayed size for density sources or the oriented intrinsic size for responsive sources. */
export type ImageProps = Omit<
  JSX.IntrinsicElements['img'],
  'src' | 'alt' | 'width' | 'height' | 'srcset' | 'loading' | 'decoding'
> & {
  readonly src: string
  /** What the picture shows; `''` for one that only decorates. */
  readonly alt: string
  readonly width: number
  readonly height: number
  /** Load at once and first, for an image seen without scrolling. */
  readonly priority?: boolean
} & (
    | {
        /** Return a URL for each density, or undefined for a source that cannot be resized. */
        readonly sized?: (src: string, width: number) => string | undefined
        readonly responsive?: never
      }
    | { readonly responsive: Responsive; readonly sized?: never }
  )

/** Native width selection with AVIF and WebP, or a single img with optional 1x and 2x sources. */
export const Image = ({
  src,
  width,
  height,
  sized,
  responsive,
  priority = false,
  ...attrs
}: ImageProps): JSX.Element => {
  const image = (url: string, srcset?: string, sizes?: string) =>
    jsx('img', {
      ...attrs,
      src: url,
      width,
      height,
      srcset,
      ...(sizes && { sizes }),
      loading: priority ? 'eager' : 'lazy',
      decoding: 'async',
      ...(priority && { fetchpriority: 'high' }),
    })
  if (!responsive) {
    const one = sized?.(src, width)
    const two = sized?.(src, width * 2)
    return image(one ?? src, one && two ? `${one} 1x, ${two} 2x` : undefined)
  }
  const { sizes, widths, url } = responsive
  if (!sizes.trim() || !widths.length || [width, height, ...widths].some((w) => !Number.isSafeInteger(w) || w <= 0))
    throw new RangeError('Image needs nonempty sizes and positive integer dimensions and widths')
  const targets = [...new Set(widths.map((w) => Math.min(w, width)))].sort((a, b) => a - b)
  const candidates = targets.map((w) => ({ w, avif: url(src, w, 'avif'), webp: url(src, w, 'webp') }))
  const list = (format: 'avif' | 'webp') => candidates.map((c) => `${c[format]} ${c.w}w`).join(', ')
  return jsx('picture', {
    children: [
      jsx('source', { type: 'image/avif', srcset: list('avif'), sizes }),
      image(candidates[0]!.webp, list('webp'), sizes),
    ],
  })
}
