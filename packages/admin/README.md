# @sleekstack/admin

Lists, search, forms and bulk deletes over an app's Repositories, for the accounts `allow` admits; everyone else gets the not-found page. A guide is at [`/docs/admin`](../../apps/docs/content/docs/admin.mdx); `apps/realworld/modules/shared/services/admin.ts` is the example.

| Export                         | What it does                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `admin(options)`               | The admin: `serve(path)` answers one admin request, for a Controller method to return            |
| `section(repository, options)` | One Model in the admin: its list columns, its search field and the fields its form edits         |
