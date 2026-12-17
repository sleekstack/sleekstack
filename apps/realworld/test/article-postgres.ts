import { Effect } from 'effect'

/** Builds the article tests' Postgres schema once: their files run together, and would race to create it. */
export default async () => {
  const url = process.env.CONDUIT_ARTICLE_TEST_POSTGRES_URL
  if (!url) return
  const { testRunner } = await import('@sleekstack/testing')
  const { testAppOn } = await import('./support')
  await testRunner(testAppOn(url))(Effect.void)
}
