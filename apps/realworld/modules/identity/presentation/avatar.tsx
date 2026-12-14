/** @jsxImportSource @sleekstack/ui */
import { useLoader } from '@sleekstack/router'
import { Image } from '@sleekstack/ui'
import { Effect } from 'effect'
import { avatarMode } from '../application/avatar-mode'

const sized = (src: string, width: number) => `${src}?w=${width}`

export function* Avatar({
  username,
  src,
  size,
  class: className,
}: {
  username: string
  src: string | null
  size: number
  class?: string
}) {
  if (!src) return <></>
  const props = { alt: '', width: size, height: size, class: className }
  if (src.startsWith('/uploads/')) return <Image {...props} src={src} sized={sized} />
  const enabled = yield* Effect.orElseSucceed(useLoader(avatarMode), () => null)
  if (enabled === null) return <></>
  return enabled ? (
    <Image {...props} src={`/avatars/${encodeURIComponent(username)}`} sized={sized} />
  ) : (
    <Image {...props} src={src} />
  )
}
