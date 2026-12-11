import { Boom } from '../../tags'

export default function* Broken() { // @error UnhandledError
  yield* new Boom()
  return <p>broken</p>
}
