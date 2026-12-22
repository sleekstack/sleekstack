# Implementation Plan: HTTP delivery

`packages/start/src/delivery.ts` (`deliver`, `DeliveryOptions`), used by `node.ts`'s `serve` after `inDocument`. Constitution: I. Conduit's built server; II. one delivery step; V. `Cache-Control` untouched, private answers stay private. No dependency, no breaking change.
