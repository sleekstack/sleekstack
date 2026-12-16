# 031: Which host must run Conduit?

**Open.** [Roadmap 9.7](../../ROADMAP.md#phase-9-conditional-work) blocks planning and implementation. No operator has identified a target beyond Node and Docker in the [spec](spec.md).

**Evidence.** `apps/realworld/Dockerfile` runs Node with `/data` for SQLite and Uploads and checks `/healthz`. `apps/realworld/package.json` lists native `sharp` and `@resvg/resvg-js` dependencies. The [deployment guide](../../apps/docs/content/docs/deploy.mdx) already describes a separate Worker (8.6).

**Choice:** If the target runs the existing process or image unchanged, check deployment configuration before proposing an adapter. Otherwise obtain the host, product tier, runtime and specific incompatibility. Ask how the host handles native dependencies, response buffering, persistent files, shared database access and long-running Workers. A disk limit alone does not select an object storage provider.

**Next:** Obtain access to a test deployment. On that target, verify linked assets, two delayed feed streams, Session persistence and logout, avatar persistence and rejected changes, and health failure, timeout and recovery. Check one welcome Mail per registration in each claimed Worker mode. Record failures and untested modes separately. Local results cannot establish host support.
