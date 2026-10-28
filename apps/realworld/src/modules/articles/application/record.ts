import { Store, useAtomValue } from '@sleekstack/ui'
import { Effect, Option } from 'effect'
import type { Article } from '../domain/model'
import { ArticleRecord, articleWire } from '../domain/record'

/**
 * The Article record of `loaded` (a loader's article): pushed from it only while the map has none, then read from the
 * map. `push` carries no fetch time, so a loader value never replaces one already in the map, which may be newer.
 */
export const useArticle = (loaded: Article) =>
  Effect.gen(function* () {
    const held = ArticleRecord.atom(loaded.slug)
    if (Option.isNone((yield* Store).get(held)))
      // The loader decoded it with the same Schema, so a `ParseError` here is a defect.
      yield* Effect.orDie(ArticleRecord.push(articleWire(loaded)))
    return Option.getOrElse(yield* useAtomValue(held), () => loaded)
  })
