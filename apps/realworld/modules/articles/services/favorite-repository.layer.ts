import { FavoriteRepository } from './favorite-repository'

/** The  `create` with `onConflict: 'ignore'` favorites an article once; `delete` unfavorites it.:favorites' Repository over the app's `Db`. */
export default FavoriteRepository.Default
