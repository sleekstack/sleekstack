# Research: Runtime Public variables

## Make one deployment decision

**Decision:** Resolve a declared subset of Public variables with Effect Config before serving or starting Mail work. Use explicit Vite build literals for defaults in both bundles. Select overrides with a server-only list. Freeze the validated result for this deployment.

**Rationale:** apps/realworld/modules/shared/site.ts uses import.meta.env.PUBLIC_CONDUIT_URL while apps/realworld/modules/shared/services/config.ts reads Config.String at runtime. apps/realworld/modules/identity/services/recovery.tsx uses that second value for reset and verification Mail. Without a change, even an unselected override can change Mail alone. apps/realworld/Dockerfile also sets SLEEK_PUBLIC_ORIGIN for request handling.

**Alternatives considered:** Rebuilding per site fails the one-build test. Trusting Host to compose a reset link gives a request control over Mail. Mutating process.env globally can mix configurations across app instances.

## Transfer only overrides

**Decision:** Send selected strings as escaped, inert JSON in the document outside the hydrated mount. Decode before starting the router. Keep runtime lookup out of browser modules.

**Rationale:** packages/ui-vite/src/server-services.ts enforces the browser prefix and rejects process.env reads. apps/realworld/dev.ts and packages/start/src/node.ts both use inDocument. apps/realworld/server.ts restricts executable scripts. Inserting data into the document wrapper after Shared page lookup also avoids persisting the transport inside cached markup.

**Alternatives considered:** Serializing all prefixed environment variables violates explicit selection. An extra configuration request races hydration. Executable assignments require changes to the script policy.

## Verify the built artifact

**Decision:** Extend the existing build test to run the same output more than once. Pair it with a captured Mail check and a browser navigation test using each deployment payload.

**Rationale:** apps/realworld/test/build.test.ts already spawns the Standalone server. apps/realworld/test/article.test.ts drives a browser through jsdom. apps/realworld/test/mail.test.ts checks rendered Mail. packages/cli/src/commands.ts performs separate client and server builds.

**Alternatives considered:** A development-only test cannot prove build defaults survive a changed environment. Checking HTML alone misses links produced after navigation.
