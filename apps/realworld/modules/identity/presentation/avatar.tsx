/** @jsxImportSource @sleekstack/ui */
import { Image } from '@sleekstack/ui'

// An uploaded picture is resized by the upload Controller (`?w=`); a linked one is shown as it is.
const sized = (src: string, width: number) => (src.startsWith('/uploads/') ? `${src}?w=${width}` : undefined)

/** A user's picture, `size` CSS pixels square. */
export const Avatar = ({ src, size, class: className }: { src: string; size: number; class?: string }) => (
  <Image src={src} alt="" width={size} height={size} class={className} sized={sized} />
)
