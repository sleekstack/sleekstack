import layer from 'virtual:sleek/server'
import type { Db } from './profiles.rpc'

export const app: [unknown, Db?] = [layer]
