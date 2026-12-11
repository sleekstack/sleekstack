import { makeAtomStore } from '@sleekstack/core'
import { startRouter } from '@sleekstack/router'
import { Layer } from 'effect'
import ServerServicesLive from 'virtual:sleek/server'
import { pages } from './app'
import { AppLive, QueriesLive } from './layers'

void startRouter(pages, {
  // German pages sit under `/de`, as `server.ts` serves them; a language switch loads the document again.
  base: /^\/de(\/|$)/.test(location.pathname) ? '/de' : '',
  layer: Layer.provideMerge(Layer.mergeAll(AppLive, QueriesLive), ServerServicesLive),
  container: document.getElementById('app')!,
  // One Store for the app, so the Identity Map keeps its records across pages.
  store: makeAtomStore(),
})
