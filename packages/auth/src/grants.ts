/**
 * What each role may do, by grant name: `grants({ moderator: ['comments.delete'] })`. An account stores its roles; a
 * Policy asks whether any of them has a grant.
 */
export interface Grants<Role extends string, Grant extends string> {
  /** The grants of each role. */
  readonly roles: { readonly [R in Role]: ReadonlyArray<Grant> }
  /** Whether any of `roles` has `grant`. A role the declaration does not name has none. */
  readonly has: (roles: ReadonlyArray<string>, grant: Grant) => boolean
}

/** The grants of each role, declared once in code. */
export const grants = <const Role extends string, const Grant extends string>(roles: {
  readonly [R in Role]: ReadonlyArray<Grant>
}): Grants<Role, Grant> => ({
  roles,
  has: (held, grant) => held.some((role) => Object.hasOwn(roles, role) && roles[role as Role].includes(grant)),
})
