/** @jsxImportSource @sleekstack/ui */
import type { Child } from '@sleekstack/ui'

/** Your Feed, with its `@modal` slot: an article opened from the feed shows over it. */
export default function FeedLayout({ children, modal }: { children?: Child; modal?: Child }) {
  return (
    <>
      {children}
      {modal}
    </>
  )
}
