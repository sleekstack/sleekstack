import layer from 'virtual:sleek/server'
import { users } from './app/users/route'
import { inner } from './app/_defaults'
import { outer } from './lib/_defaults'
import { user } from './modules/users/domain/user'
import { store } from './modules/users/services/store'

export const app = [layer, users, inner, outer, user, store]
