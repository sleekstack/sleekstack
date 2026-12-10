import { Transfer } from '@sleekstack/ui'
import type { QueryClient } from '@tanstack/query-core'
import { Layer } from 'effect'
import { QueryClientTag } from '../../client'
import { transfer } from '../../transfer'

/** A layer providing `client` and the `Transfer` that carries it through a server render. */
export const withTransfer = (client: QueryClient) =>
  Layer.merge(Layer.succeed(QueryClientTag, client), Layer.succeed(Transfer, transfer(client)))
