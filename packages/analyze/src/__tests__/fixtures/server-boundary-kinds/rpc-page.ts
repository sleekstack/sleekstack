import { Notes } from 'virtual:sleek/rpc'
import * as notes from './notes.rpc'
import * as db from './db.layer'

export const page = [Notes, notes, db]
