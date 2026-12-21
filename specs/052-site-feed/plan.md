# Implementation Plan: Site feed

`packages/start/src/site.ts` gains `atomFeed`, beside `sitemap`; Conduit adds `app/feed.xml/route.ts` over `Article.where` as a signed-out viewer, as its sitemap does. Constitution: I. Conduit's feed; II. the site-file helpers' one place; V. the feed reads as a signed-out visitor, so no private draft or flag reaches it.
