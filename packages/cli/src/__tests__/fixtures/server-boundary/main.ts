import layer from 'virtual:sleek/server'
import { live } from './server/profiles.rpc'

export const app = [layer, live]
