# 021 data model

**Variant and revision.** Reuse [020](../020-refresh-stale-pages/data-model.md). A configured origin, locale and exact path/query identify one anonymous copy. Global and locale-neutral path generations fence every write. No second key for streams.

## Attempt

Each attempt belongs to one request. Release the reader and buffer on every terminal exit.

- `Attempt.sourceReader`: exclusive source reader, cancelled upstream on disconnect.
- `Attempt.cancellationSignal`: request-local cancellation. Cancellation excludes storage even if the reader returns `done`.
- `Attempt.status`: original HTTP status. Only 200 qualifies for storage.
- `Attempt.publicHeaders`: public response headers after rule checks. Private headers or cookie attempts through completion exclude storage.
- `Attempt.initialHead`: original encoded head for replay with the same late updates, applied once.
- `Attempt.orderedByteChunks`: private buffer, never a Cache entry. Append each chunk once. Concatenate before UTF-8 decoding or decode incrementally with a final flush.
- `Attempt.revision`: 020 Revision captured before rendering. Compare at conditional commit.
- `Attempt.completionSignal`: request-local renderer notification, settled exactly once. Require success and clean EOF before storage.

## Outcome

`Outcome.state` starts `pending`. It becomes `complete` only after every required Loader encoded successfully, all swaps and late Metadata were emitted, transfer serialization finished and no cookie was requested. Terminal exclusions are `missing`, `redirect`, `failed`, `interrupted` and `cookie-setting`. Component recovery cannot clear an exclusion. An empty successful list is valid; missing transfer data is a failure.

## Delivery transitions

| State      | Event                                             | Next state                                                              |
| ---------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| Resolving  | Missing or redirect before shell                  | Live 404 or redirect, no storage                                        |
| Resolving  | Eligible shell ready                              | Delivering; send immediately                                            |
| Delivering | More bytes                                        | Forward once and append once                                            |
| Delivering | Late missing                                      | Replace fallback, retain sent status, exclude                           |
| Delivering | Error, cancellation, navigation or private output | Discard; cancel upstream on disconnect                                  |
| Delivering | Clean EOF and complete outcome                    | Compare captured revision and commit before closing the consumer stream |
| Committing | Revision changed                                  | Discard this attempt, preserve newer copy                               |
| Committing | Stored                                            | Start 020 deadlines at completion                                       |

Another cold reader can have a separate attempt. Only the first successful conditional commit for a revision wins. A failed attempt never deletes a successful one. No new persistent fields beyond 020.
