/** @jsxImportSource @sleekstack/ui */

/** Shown in the layout while a page below waits on data its route did not load first. */
export default function Loading() {
  return (
    <div class="container page">
      <div class="article-preview loading">Loading…</div>
    </div>
  )
}
