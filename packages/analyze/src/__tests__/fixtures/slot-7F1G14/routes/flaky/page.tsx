import { Boom } from '../../tags'

// Its folder's error file handles the failure.
export default function* Flaky() {
  yield* new Boom()
  return <p>flaky</p>
}
