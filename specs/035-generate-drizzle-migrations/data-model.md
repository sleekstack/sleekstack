# Article Migration data model

- `Baseline.schemas`: required pair of Kit snapshots derived from `sqliteSchema` and `pgSchema` in `modules/shared/services/article-schema.ts`. Start at 0007. Ignore volatile snapshot identifiers. Never infer the baseline from a running database.
- `Proposal.column`: one new, identically named lowercase SQL identifier on `articles`, nullable text or integer in both definitions. No defaults or other changes. Existing ids, author references, tags, links, indexes and all stored values stay intact.
- `Proposal.key`: next numeric id after the largest Migration filename, padded to at least four digits, plus `_add_` and the column name. One key covers both drivers.
- `Proposal.sql`: one Kit ADD statement per driver. Only the selected statement executes. Review the statements and the proposed next baseline together.

Equal definitions produce nothing. A valid difference becomes pending, never applied. Review either discards the pair or promotes it to the baseline and Migration glob. Db records the key on success and skips it thereafter. A failed review changes neither the accepted baseline nor Db history.
