import layer from 'virtual:sleek/server'
import { live } from './direct.rpc' // @error ServerFileInClientGraph
import type { Db } from './typed.rpc'
import './page'

export const app: [unknown, unknown, Db?] = [layer, live]
