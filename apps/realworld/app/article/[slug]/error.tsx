/** @jsxImportSource @sleekstack/ui */
import type { ErrorProps } from '@sleekstack/router'

/** Shown in the layout in place of an article page that failed to load; a missing article is the not-found page. */
export default function ArticleError({ retry }: ErrorProps) {
  return (
    <div class="container page article-error">
      <h1>This article could not be loaded</h1>
      <button class="btn btn-outline-primary" type="button" onClick={retry}>
        Try again
      </button>
    </div>
  )
}
