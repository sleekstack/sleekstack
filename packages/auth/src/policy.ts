import { Effect, Schema } from 'effect'

/** The viewer may not take `action` on the resource. The app maps it to its own answer (HTTP 403). */
export class Forbidden extends Schema.TaggedError<Forbidden>()('Forbidden', { action: Schema.String }) {}

/** Who may take which action on one kind of resource: a rule per action. */
export interface Policy<Viewer, Resource, Action extends string> {
  /** The rules, by action. */
  readonly rules: { readonly [A in Action]: (viewer: Viewer, resource: Resource) => boolean }
  /** Whether `viewer` may take `action` on `resource`. */
  readonly can: (viewer: Viewer, action: Action, resource: Resource) => boolean
}

/**
 * A `Policy` for one kind of resource, typed by its viewer and resource first:
 * `policy<User, Article>()({ update: (user, article) => article.authorId === user.id })`.
 */
export const policy =
  <Viewer, Resource>() =>
  <const Action extends string>(rules: {
    readonly [A in Action]: (viewer: Viewer, resource: Resource) => boolean
  }): Policy<Viewer, Resource, Action> => ({
    rules,
    can: (viewer, action, resource) => rules[action](viewer, resource),
  })

/** Succeeds when `policy` lets `viewer` take `action` on `resource`, else fails with `Forbidden`. */
export const authorize = <Viewer, Resource, Action extends string>(
  policy: Policy<Viewer, Resource, Action>,
  viewer: Viewer,
  action: Action,
  resource: Resource,
): Effect.Effect<void, Forbidden> =>
  policy.can(viewer, action, resource) ? Effect.void : Effect.fail(new Forbidden({ action }))
