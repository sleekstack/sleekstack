import { Data } from 'effect'

/** A hook or atom needs a service (such as the `Store`) that is not provided. */
export class MissingDependency extends Data.TaggedError('MissingDependency')<{
  readonly service: string
  readonly missing: string
  readonly message: string
}> {}

/** Atoms read each other in a cycle (`path` lists their labels). */
export class AtomCycle extends Data.TaggedError('AtomCycle')<{
  readonly path: readonly string[]
  readonly message: string
}> {}
