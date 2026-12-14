/** @jsxImportSource @sleekstack/ui */
import { Retry, useLoader } from '@sleekstack/router'
import { Effect, Option } from 'effect'
import { globalArticles, HomePage } from '../_home'

export default function* Page() {
  if (Option.isSome(yield* Effect.serviceOption(Retry))) yield* useLoader(globalArticles.first)
  return <HomePage />
}

export const loaders = [globalArticles.first]

export const staticParams = Effect.succeed([{}])

/** Signed-out visitors share one render of the home page, rendered again at most once a minute. */
export const revalidate = 60
