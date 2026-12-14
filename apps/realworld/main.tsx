import { makeAtomStore } from '@sleekstack/core'
import { startRouter } from '@sleekstack/router'
import { PublicValues, readPublicValues } from '@sleekstack/start/client'
import { Layer } from 'effect'
import { pageLanguage, publicDeclarations } from './modules/shared/site'
import ServerServicesLive from 'virtual:sleek/server'
import { pages } from './app'
import { AppLive, QueriesLive } from './layers'

const values = readPublicValues(publicDeclarations, document.querySelector('[data-sleek-public]')?.textContent ?? null)

void startRouter(pages, {
  ...pageLanguage(values, location),
  layer: Layer.provideMerge(
    Layer.mergeAll(AppLive, QueriesLive, Layer.succeed(PublicValues, values)),
    ServerServicesLive,
  ),
  container: document.getElementById('app')!,
  // One Store for the app, so the Identity Map keeps its records across pages.
  store: makeAtomStore(),
})
