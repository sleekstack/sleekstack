import { absoluteUrl, sitemap } from '@sleekstack/start'
import { Effect } from 'effect'
import { sitemapPage } from '../../../modules/articles/services/sitemap'

/** Sitemap file `<n>.xml`: the `n`th page of articles, newest first; the first also lists the home page. */
export const GET = (input: { readonly params: { readonly file: string } }) =>
  Effect.gen(function* () {
    const n = /^(0|[1-9]\d{0,6})\.xml$/.exec(input.params.file)?.[1]
    if (n === undefined) return new Response(null, { status: 404 })
    const { articles } = yield* sitemapPage(Number(n))
    if (articles.length === 0 && n !== '0') return new Response(null, { status: 404 })
    return sitemap([
      ...(n === '0' ? [{ url: yield* absoluteUrl('/'), changeFrequency: 'hourly' as const }] : []),
      ...(yield* Effect.forEach(articles, (a) =>
        Effect.map(absoluteUrl(`/article/${encodeURIComponent(a.slug)}`), (url) => ({
          url,
          lastModified: a.updatedAt,
        })),
      )),
    ])
  })
