/**
 * @sleekstack/admin: pages that list, search, edit and delete the rows of chosen Models, for the accounts `allow`
 * admits. Everyone else gets the app's not-found page, so the admin cannot be told from a missing path. The pages are
 * rendered on the server with no script: forms post back to the admin's own Controller.
 */
import type { Field, Model } from '@sleekstack/model'
import { NotFoundPage, Request } from '@sleekstack/start'
import { type Context, Effect, Schema, SchemaIssue } from 'effect'

/** What the admin uses of a Repository of `@sleekstack/model/server`. */
interface AdminRepository {
  readonly model: Model
  filter(where: object, options?: object): Effect.Effect<ReadonlyArray<object>, unknown>
  count(where?: object): Effect.Effect<number, unknown>
  get(where: object): Effect.Effect<object | undefined, unknown>
  update(where: object, values: object): Effect.Effect<void, unknown>
  delete(where: object): Effect.Effect<void, unknown>
}

type FieldOf<S> = S extends { readonly model: { readonly columns: infer C } } ? keyof C & string : string

/** One Model in the admin: the columns its list shows, the text field its search looks in, the fields a form edits. */
export interface AdminSection<I = any> {
  readonly repository: Context.Key<I, AdminRepository>
  readonly title: string
  readonly list: ReadonlyArray<string>
  readonly search?: string
  readonly edit: ReadonlyArray<string>
}

/** A section for the Repository `repository`, its field names typed from its Model. */
export const section = <I, S extends AdminRepository>(
  repository: Context.Key<I, S>,
  options: {
    readonly title: string
    readonly list: ReadonlyArray<FieldOf<S>>
    readonly search?: FieldOf<S>
    readonly edit?: ReadonlyArray<FieldOf<S>>
  },
): AdminSection<I> => ({ repository, edit: [], ...options })

/** The options of `admin`. */
export interface AdminOptions<R, Sections extends Readonly<Record<string, AdminSection>>> {
  /** Where the admin is served, such as `/admin`: its Controller's route. */
  readonly path: string
  readonly title: string
  /** Whether the request's account may use the admin; when not, every admin path is the not-found page. */
  readonly allow: Effect.Effect<boolean, never, R>
  readonly sections: Sections
}

type SectionId<S> = S[keyof S] extends AdminSection<infer I> ? I : never

const PAGE = 20

const escape = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

const page = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title></head><body><main>${body}</main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } },
  )

const seeOther = (location: string) => new Response(null, { status: 303, headers: { location } })

/** A form value as the field's app value: a number, a checkbox's boolean, parsed JSON, or null for a blank nullable. */
const fromForm = (field: Field, raw: FormDataEntryValue | null): unknown => {
  const { column } = field
  if (column.type === 'boolean') return raw !== null
  const text = typeof raw === 'string' ? raw : ''
  if (column.null && text === '') return null
  // Text that is no number stays text, so the field's Schema refuses it with its own message.
  if (column.type === 'integer') return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : text
  if (column.type === 'json') {
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  }
  return text
}

const toForm = (field: Field, value: unknown) =>
  field.column.type === 'json' ? JSON.stringify(value) : value === null || value === undefined ? '' : String(value)

/** The messages of a refused write, by field. */
const messagesOf = (error: Schema.SchemaError) => {
  const out: Record<string, Array<string>> = {}
  for (const issue of SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues) {
    const [first] = issue.path ?? []
    const key = String(typeof first === 'object' && first !== null && 'key' in first ? first.key : (first ?? ''))
    ;(out[key] ??= []).push(issue.message)
  }
  return out
}

/**
 * The admin: `serve(path)` answers the request at `path` below `options.path` (`''` for its index), as a Controller
 * method at `<path>/[...path]` calls it. GET answers a page; POST saves a form, deletes one row or the selected ones,
 * then redirects. A path no section serves, or any request `allow` refuses, fails with `NotFoundPage`.
 */
export const admin = <R, const Sections extends Readonly<Record<string, AdminSection>>>(
  options: AdminOptions<R, Sections>,
) => {
  const base = options.path.replace(/\/$/, '')
  const nav = `<nav><a href="${escape(base)}">${escape(options.title)}</a> ${Object.entries(options.sections)
    .map(([name, s]) => `<a href="${escape(`${base}/${name}`)}">${escape(s.title)}</a>`)
    .join(' ')}</nav>`

  const serve = (path: string): Effect.Effect<Response, NotFoundPage, Request | R | SectionId<Sections>> =>
    Effect.gen(function* () {
      if (!(yield* options.allow)) return yield* new NotFoundPage()
      const request = yield* Request
      const url = new URL(request.url)
      const [name, id, action, ...rest] = path.split('/').filter(Boolean)
      if (!name) {
        if (request.method !== 'GET') return yield* new NotFoundPage()
        return page(options.title, `<h1>${escape(options.title)}</h1>${nav}`)
      }
      const s = Object.hasOwn(options.sections, name) ? options.sections[name] : undefined
      if (!s || rest.length) return yield* new NotFoundPage()
      const repository = (yield* s.repository) as AdminRepository
      const { model } = repository
      const columns = model.columns as Record<string, Field>
      const [key, ...composite] = model.primaryKey
      if (!key || composite.length)
        return yield* Effect.die(new Error(`${model.table}: the admin needs one primary key`))
      const keyOf = (raw: string) => (columns[key]!.column.type === 'integer' ? Number(raw) : raw)
      const listUrl = `${base}/${name}`

      if (request.method === 'POST' && id === 'delete' && !action) {
        const form = yield* Effect.promise(() => request.formData())
        const ids = form.getAll('ids').map((raw) => keyOf(String(raw)))
        if (ids.length) yield* Effect.orDie(repository.delete({ [key]: { in: ids } }))
        return seeOther(listUrl)
      }
      if (!id) {
        if (request.method !== 'GET') return yield* new NotFoundPage()
        const q = url.searchParams.get('q') ?? ''
        const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0))
        const where = s.search && q ? { [s.search]: { contains: q } } : {}
        const [rows, total] = yield* Effect.orDie(
          Effect.all([
            repository.filter(where, { orderBy: [[key, 'desc']], limit: PAGE, offset }),
            repository.count(where),
          ]),
        )
        const head = s.list.map((f) => `<th>${escape(f)}</th>`).join('')
        const body = rows
          .map((row) => {
            const r = row as Record<string, unknown>
            const cells = s.list
              .map((f, i) => {
                const text = escape(toForm(columns[f]!, r[f]))
                return `<td>${i === 0 ? `<a href="${escape(`${listUrl}/${r[key]}`)}">${text}</a>` : text}</td>`
              })
              .join('')
            return `<tr><td><input type="checkbox" name="ids" value="${escape(r[key])}" aria-label="Select ${escape(r[key])}"></td>${cells}</tr>`
          })
          .join('')
        const search = s.search
          ? `<form method="get" role="search"><label>Search ${escape(s.search)} <input name="q" value="${escape(q)}"></label> <button>Search</button></form>`
          : ''
        const link = (at: number, label: string) =>
          `<a href="${escape(`${listUrl}?${new URLSearchParams({ ...(q && { q }), offset: String(at) })}`)}">${label}</a>`
        const pager = [
          offset > 0 ? link(Math.max(0, offset - PAGE), 'Previous') : '',
          offset + PAGE < total ? link(offset + PAGE, 'Next') : '',
        ].join(' ')
        return page(
          `${s.title} | ${options.title}`,
          `<h1>${escape(s.title)}</h1>${nav}${search}<p>${total} found</p>` +
            `<form method="post" action="${escape(`${listUrl}/delete`)}"><table><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table>` +
            `<button>Delete selected</button></form>${pager}`,
        )
      }

      const where = { [key]: keyOf(id) }
      const row = (yield* Effect.orDie(repository.get(where))) as Record<string, unknown> | undefined
      if (!row) return yield* new NotFoundPage()
      if (request.method === 'POST' && action === 'delete') {
        yield* Effect.orDie(repository.delete(where))
        return seeOther(listUrl)
      }
      if (action) return yield* new NotFoundPage()
      const form = (values: Record<string, unknown>, errors: Record<string, ReadonlyArray<string>>, status = 200) => {
        const inputs = s.edit
          .map((f) => {
            const field = columns[f]!
            const value = toForm(field, values[f])
            const control =
              field.column.type === 'boolean'
                ? `<input type="checkbox" name="${escape(f)}"${values[f] ? ' checked' : ''}>`
                : field.column.type === 'json' || (field.column.type === 'text' && value.length > 80)
                  ? `<textarea name="${escape(f)}" rows="6">${escape(value)}</textarea>`
                  : `<input name="${escape(f)}" value="${escape(value)}">`
            const messages = (errors[f] ?? []).map((m) => `<strong>${escape(m)}</strong>`).join(' ')
            return `<p><label>${escape(f)} ${control}</label> ${messages}</p>`
          })
          .join('')
        return page(
          `${s.title} ${id} | ${options.title}`,
          `<h1>${escape(s.title)} ${escape(id)}</h1>${nav}` +
            `<form method="post">${inputs}<button>Save</button></form>` +
            `<form method="post" action="${escape(`${listUrl}/${id}/delete`)}"><button>Delete</button></form>`,
          status,
        )
      }
      if (request.method !== 'POST') return form(row, {})
      const submitted = yield* Effect.promise(() => request.formData())
      const values = Object.fromEntries(s.edit.map((f) => [f, fromForm(columns[f]!, submitted.get(f))]))
      const checked = yield* Effect.result(
        Schema.decodeUnknownEffect(model.update as unknown as Schema.Codec<object>, { errors: 'all' })(values),
      )
      if (checked._tag === 'Failure') return form({ ...row, ...values }, messagesOf(checked.failure), 422)
      yield* Effect.orDie(repository.update(where, checked.success))
      return seeOther(listUrl)
    })

  return { serve }
}
