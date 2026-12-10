import { deep } from './deep.rpc' // @error ServerFileInClientGraph
import { type Row } from './typed.rpc'
export type { Db } from './typed.rpc'

export const rows: Row[] = [deep]
export const lazy = () => import('./lazy.rpc') // @error ServerFileInClientGraph
