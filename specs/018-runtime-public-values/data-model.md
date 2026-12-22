# Data model: Runtime Public variables

- **Declaration:** exact public name, explicit Vite build literal or default, and decoder. Conduit declares PUBLIC_CONDUIT_URL with the existing localhost default. Later declarations such as 017 must opt in separately. Never discover allowed names by enumerating the environment.
- **Selection:** a server-only comma-separated list of declared PUBLIC_ names. Missing or empty list means no runtime overrides. Trim names, deduplicate, reject empty interior names, undeclared names and private names before reading values.
- **Public origin:** normalized absolute HTTP(S) origin with optional port, no credentials, whitespace, backslashes, non-root path, query or fragment. Permit HTTP for local use. A selected missing, blank or malformed value is an error, never a build fallback.
- **Deployment snapshot:** immutable effective values (build defaults overlaid by selected values) and a separate selected-only transfer record. Scope to one app instance and one browser document. A restart selects a new snapshot. The build remains unchanged.
- **Configuration failure:** key plus reason (not-public, undeclared, missing, invalid or conflicting-origin). Never include a raw value, URL parser input, environment dump or original exception in diagnostics.

Resolve and validate before services start. Publish the entire snapshot or fail without starting. The browser decodes the transfer before hydration and keeps it through navigation. No database or browser storage.
