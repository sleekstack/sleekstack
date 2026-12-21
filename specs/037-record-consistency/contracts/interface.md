# Interface contract: Record consistency

## Record Type (FR-001 to FR-003)

`find(id)` keeps its existing signature. Within a live Store, concurrent readers of the same Record Type, id and unchanged slot share one Record Adapter call. A failed call is not cached.

| Event                                                                         | Observable result                                                                                                        |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Matching decoded id and unchanged state                                       | Ingest under the requested id and return the decoded record.                                                             |
| Successful reply after `push` or `evict`, including eviction of an empty slot | Interrupt its waiters without publishing the reply. A new find need not wait. Old cleanup cannot remove its replacement. |
| Different decoded id                                                          | Interrupt without writing either slot.                                                                                   |
| Adapter or Schema failure after eviction                                      | Preserve the typed failure, not an interruption.                                                                         |
| Store disposal                                                                | Interrupt pending work without writing. Other Stores are independent.                                                    |

A successful service call alone does not update the Identity Map. Apply `push` to the accepted record and `evict` to a retired id. Model does not infer list timing.

## Conduit articles module (FR-004 to FR-006)

- `pushWritten(article, previousSlug = article.slug)`: use the returned slug for creation and same-slug saves. The editor supplies the original slug on update. A rename acknowledges both at the same tick and retires the old record before pushing the saved record.
- `pushDeleted(slug)`: call only after `ArticlesApi.delete` succeeds, including each successful Settings item. Refusals retain their record, selection and error reporting.
- `loadArticles(fetch)` and `enter(loaded, articles)`: check each article against the start of the load, not the time of entry. Skip stale pushes, not the whole list. This does not filter the returned list payload. Later reads may reuse a slug.

No change to the RPC contract, Model API or server authorization.
