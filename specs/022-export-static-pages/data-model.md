# 022 data model

## Selection

Resolve each input through 016–019.

- `Selection.paths`: original ordered public path inputs, retained for reporting.
- `Selection.origin`: one configured public origin per release. Use separate release roots in domain mode.
- `Selection.locale`: resolved public locale for this input.
- `Selection.pathname`: localized public pathname, including `/de` in segment mode.
- `Selection.search`: only an empty page query qualifies for export.
- `Selection.neutralPath`: locale-neutral invalidation pathname without query.

## PreparedSource

Require a fresh anonymous 019 render, not a stale lookup. Accept only a complete public 200 with no cookie write.

- `PreparedSource.page`: enumerated public Page, never a guarded or missing path.
- `PreparedSource.params`: concrete parameters from that enumeration.
- `PreparedSource.generationPair`: global `page` and `page:<neutral path>` generations captured before rendering and checked again at release.
- `PreparedSource.language`: selected language of the rendered document.
- `PreparedSource.metadata`: final Metadata from this render.
- `PreparedSource.body`: complete public HTML after Deferred loaders settle.
- `PreparedSource.encodedLoaderData`: matching successful public transfer. An explicit empty feed is valid, a missing result is not.

## Document

- `Document.file`: root `index.html` or decoded safe segments followed by `/index.html`. Reject collisions and escapes.
- `Document.markup`: final markup without pending swaps or executable bootstrap. Preserve absolute canonical and Open Graph URLs.
- `Document.data`: inert public Loader data only.
- `Document.anchors`: resolve against the selected origin. Rewrite to directory URLs only for complete destinations.

## Asset

Resolve CSS imports and URLs relative to the stylesheet. Stop cycles, preserve fragments on rewritten references and prune unreachable assets.

- `Asset.sourceUrl`: allowed public local URL including query. Deduplicate identical sources. Never follow redirects or fetch remote or private sources.
- `Asset.mediaType`: media type of the allowed public resource.
- `Asset.outputFilename`: safe release-relative file, distinct for different local query variants.
- `Asset.bytes`: public bytes only. Exclude private Storage and draft covers, including derived images.
- `Asset.dependentDocuments`: all direct and transitive dependents. A missing or denied dependency invalidates each dependent Page.

## Report

Return one result per input in order. Never disclose a body, private filesystem path, credential or stack trace.

- `Report.path`: original input path.
- `Report.status`: `complete` only after rename, `unsupported` for excluded selections, `incomplete` for failed preparation or release.
- `Report.file`: released document path, required only for complete results and absent otherwise.
- `Report.assets`: required released asset paths, present only for complete results, including an empty list when none are needed.
- `Report.reason`: absent on success. For `unsupported` use `guarded`, `dynamic`, `unprepared`, `query` or `unknown`. For `incomplete` use `render-failed`, `private`, `missing-asset`, `invalidated`, `write-failed` or `batch-aborted`.

## Lifecycle

Validate selection → classify against the public preparation set → capture generations before rendering → prepare → stage documents and dependency closure → validate links and files → compare all generations under the publication lock → rename → report. A path invalidation covers all locales, origins and searches. Reject the staged batch on any generation conflict. Never overwrite distributed files. Clean failed staging trees; a new release uses a new directory. No snapshot tables or separate cache.
