# 028: Which external script does Conduit need?

**Open.** [Roadmap 9.4](../../ROADMAP.md#phase-9-conditional-work) blocks planning and implementation. No requested function, provider or script URL is identified. The recording script in the [spec](spec.md) only measures starts.

**Evidence.** `apps/realworld/index.html` loads the local entry. `apps/realworld/server.ts` allows scripts from self and the stream script hash. Its external stylesheet and font permissions do not allow external scripts.

**Choice:** Keep the function local or omit it with no new permissions. For an external dependency, name the user benefit, exact source, eligible Pages, required network destinations and data the provider can read or receive. Explain why local code is insufficient. Keep loading off by default.

**Next:** Review the provider’s data flow, including a visit from an eligible public Page to Settings or a Saved draft in the same document. A load restriction alone does not isolate later Pages. Reject exposure of private data or broad CSP changes. If selected, verify no server or early fetch, one start across navigation, unrelated sources blocked, and continued reading without retries on failure.
