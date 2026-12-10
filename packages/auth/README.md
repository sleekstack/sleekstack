# @sleekstack/auth

Passwords, signed tokens and the session cookie. A guide is at [`/docs/auth`](../../apps/docs/content/docs/auth.mdx); `apps/realworld/modules/identity/services` is the example.

| Export                            | What it does                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `hashPassword(password)`          | A salted scrypt hash, `scrypt$<salt>$<key>`                                                  |
| `verifyPassword(password, hash)`  | Whether `password` matches; a malformed hash matches nothing                                 |
| `signToken(subject, { ttl })`     | A JWT (HS256) naming `subject`, valid for `ttl` (default 30 days) from the Effect `Clock`     |
| `verifyToken(token)`              | The subject, or `InvalidToken` (`malformed` or `expired`)                                     |
| `AuthSecret`                      | The signing secret's Tag (a `Redacted` string)                                                |
| `authSecretFromEnv(name)`         | `AuthSecret` from `name` (default `AUTH_SECRET`); a dev fallback, required in production       |
| `session(name, { maxAge })`       | The session cookie: `token`, `start(token)`, `end`                                            |
