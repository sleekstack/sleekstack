# Acceptance evidence: Production record consistency

**Basis**: Prior implementation results supplied for 037, checked against the production code and test assertions. These are not new runs or results from the discarded 036 trial.

| Scope   | Before                                                     | After                                           |
| ------- | ---------------------------------------------------------- | ----------------------------------------------- |
| Model   | Four of six new regression tests initially failed.         | 28 Model tests passed, including the six below. |
| Conduit | A delayed result restored the retired slug after a rename. | Four focused suites passed, 68 tests total.     |

## US1: Model

[Adapter tests](../../packages/model/src/__tests__/adapter.test.ts) exercise [findOf](../../packages/model/src/adapter.ts). The prior result does not identify which four cases failed.

| Regression                                 | Acceptance observation                                                   | Criteria |
| ------------------------------------------ | ------------------------------------------------------------------------ | -------- |
| Push while two readers wait                | Both interrupted, zero notifications, saved value retained.              | SC-001   |
| Rename during a find                       | Old id absent, new id retains saved value.                               | SC-003   |
| Evict empty slot, finish old request first | Two calls total. A third reader joins the replacement after old cleanup. | SC-002   |
| Push, finish replacement first             | Fresh value survives. Same id in another Store completes independently.  | SC-002   |
| Fail after eviction                        | `NotFound` and `SchemaError` remain typed. Slot stays empty.             | SC-002   |
| Return another decoded id                  | Interrupted, requested slot empty, other slot unchanged.                 | SC-001   |

Existing cases cover call sharing, retry after failure and disposal. The [README](../../packages/model/README.md) and [Record Type](../../packages/model/src/record.ts) document the contract.

## US2 and US3: Conduit

| Focused suite                                                                        | What the assertions establish                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [article-consistency.test.ts](../../apps/realworld/test/article-consistency.test.ts) | SC-003: Start list and finds, apply edit, rename or delete, then release separately. Affected finds interrupt. Other records load and a later list reuses the old slug.                                                |
| [records.test.ts](../../apps/realworld/test/records.test.ts)                         | SC-003/004: A prefetched result entered after rename gives absent, saved and unrelated records respectively. With mixed Settings results, the accepted slot stays empty after late entry and the refused slot remains. |
| [article.test.ts](../../apps/realworld/test/article.test.ts)                         | SC-003: The editor changes slug and evicts the previous id. Successful owner deletion navigates home and the article is gone.                                                                                          |
| [my-articles.test.ts](../../apps/realworld/test/my-articles.test.ts)                 | SC-004: Only the refused slug remains selected. Settings reports `article is not yours`.                                                                                                                               |

## Limits

The race assertions inspect the Identity Map, not every rendered list or server response. The four-suite count includes existing cases. See [quickstart](quickstart.md) for focused reproduction. The original Model checklist also named `pnpm turbo run test build typecheck --filter=@sleekstack/model...`. No separate build or typecheck result is inferred from the test counts. No global checks, release verification or test reruns were performed for this documentation pass.
