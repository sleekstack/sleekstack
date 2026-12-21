# OpenAPI contract

Extend `ControllerMethodEntry` with optional `summary` and `declaredErrors` from the Analyzer. The Vite plugin emits escaped literals in server code for both class and named methods. Keep dispatch unchanged. Proposed `OpenApiOptions.errorResponse({route, method})` selects a resolver for that operation. Without the option or when selection returns `undefined`, preserve existing response generation, including the generic `default` and existing HTML presentation. Select GET, PUT and DELETE on the article slug route explicitly, independently of declaration count.

For selected operations the resolver maps each declared Schema identity to `{status, description, schema}` or `undefined`. Emit only mapped failures alongside success, never a generic `default`, even if none map or the last declaration disappears. Share public descriptors with Defaults, not its request-dependent logic. Never serialize internal errors.

`GET /api/openapi.json` and script-free `GET /api/docs` expose the same operation summaries, parameters, bodies and responses. For `/api/articles/{slug}`:

| Method | Summary source                         | Declared public errors                                                                                                                                  |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | Viewer-specific article read           | 404 `errors.article: ["not found"]`                                                                                                                     |
| PUT    | Owner update with possible slug change | 401 `errors.token` message list, 403 `errors.article: ["is not yours"]`, 404 as GET, 422 `errors` mapping field names to string lists including `title` |
| DELETE | Owner deletion                         | 401, 403 and 404 as PUT, no validation error                                                                                                            |

GET and PUT retain 200 `{article}` from their own success Schema. Retain the generator's existing success policy for other methods. Do not infer success codes from comments. Missing description omits `summary`, not method or responses. A signed-out edit reports a missing token, not a GET declaration.

Each error uses `responses[status].description` and `content["application/json"].schema`. Group alternatives per the data model. For selected operations HTML lists each status once with description and schema, including alternatives and referenced components. Escape summaries, paths, descriptions and schema text. Never interpret markup or include private notes. Preserve prefix filtering, operation ids and input requiredness. The shared public descriptions tell readers to stop the lookup for an absent article (404) and correct the named field for validation errors (422). Do not change live error bodies.
