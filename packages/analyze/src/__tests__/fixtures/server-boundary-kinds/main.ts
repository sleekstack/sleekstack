import layer from 'virtual:sleek/server'
import { users } from './app/users/route'
import { inner } from './app/_defaults'
import { outer } from './lib/_defaults'

export const app = [layer, users, inner, outer]
