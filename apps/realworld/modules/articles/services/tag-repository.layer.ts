import { TagRepository } from './tag-repository'

/** The  `createMany` with `onConflict: 'ignore'` stores new names; `filter` by `in` reads their ids.:tags' Repository over the app's `Db`. */
export default TagRepository.Default
