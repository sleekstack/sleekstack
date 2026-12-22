import { Schema } from 'effect'

/** Removes the tags no article uses any more. Queued unique: one waiting run serves every write before it. */
export class PruneTags extends Schema.TaggedClass<PruneTags>()('PruneTags', {}) {}
