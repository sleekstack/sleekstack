import { Db, Boom } from '../../../../tags'
export default function* Side(){ yield* Db; yield* new Boom(); return <aside/> }