# Implementation Plan: Nested writes

`packages/record/src/serializer.ts` (`nested`, `NestedField`, `defineSerializer` option), `packages/model/src/server.ts` (`relate`). Conduit: `TagModel.name` rule, `ArticleSerializer` `nested`, the article validation picks `tagList`, `Articles.saveTags` calls `relate`. Constitution: I. Conduit's publish; II. Serializer validates, Repository writes, as for other fields; III. `ValidationError` for a refused tag; IV. one transaction on both Dialects.
