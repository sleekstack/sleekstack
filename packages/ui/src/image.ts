import { type JSX, jsx } from './jsx-runtime'

/** `Image` props: an `<img>`'s attributes with its size required, and how to ask for its file at another width. */
export type ImageProps = Omit<
  JSX.IntrinsicElements['img'],
  'src' | 'alt' | 'width' | 'height' | 'srcset' | 'loading' | 'decoding'
> & {
  readonly src: string
  /** What the picture shows; `''` for one that only decorates. */
  readonly alt: string
  /** The displayed size in CSS pixels, reserved before the file loads so nothing below it moves. */
  readonly width: number
  readonly height: number
  /**
   * `src` at most `width` pixels wide, or `undefined` when its server cannot resize it: `?w=` for a file `Storage`
   * serves. It gives the 1x and 2x sources.
   */
  readonly sized?: (src: string, width: number) => string | undefined
  /** Load at once and first, for an image seen without scrolling. Default: once it nears the viewport. */
  readonly priority?: boolean
}

/**
 * An `<img>` that reserves its size, decodes off the main thread and loads lazily, with a `srcset` of its 1x and 2x
 * sizes when `sized` can ask for them.
 */
export const Image = ({ src, width, height, sized, priority = false, ...attrs }: ImageProps): JSX.Element => {
  const one = sized?.(src, width)
  const two = sized?.(src, width * 2)
  return jsx('img', {
    ...attrs,
    src: one ?? src,
    width,
    height,
    ...(one && two && { srcset: `${one} 1x, ${two} 2x` }),
    loading: priority ? 'eager' : 'lazy',
    decoding: 'async',
    ...(priority && { fetchpriority: 'high' }),
  })
}
