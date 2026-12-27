#!/usr/bin/env thence
// Runs a Node file or a package's command on thence: `sleekstack-thence dist/server/index.js`, `sleekstack-thence vite`.
import { load } from '@sleekstack/start/thence'
import { Effect } from 'effect'

export default Effect.promise(load)
