import { Context, Effect, Layer } from 'effect'
import { mount, type ActionEvent } from '@sleekstack/ui'

class Log extends Context.Service<Log, { readonly line: (s: string) => Effect.Effect<void> }>()('Log') {}
class Boom {
  readonly _tag = 'Boom'
}

const log = () => Effect.flatMap(Log, (l) => l.line('click'))
const boom = () => Effect.fail(new Boom())
declare const opaque: any

const Needs = () => <button onClick={log}>a</button> // @error MissingDependency
const Fails = () => <button onClick={() => boom()}>b</button> // @error UnhandledError
const Handled = () => <button onClick={() => boom().pipe(Effect.catchTag('Boom', () => Effect.void))}>c</button>
const SaveNeeds = () => <form action={(e: ActionEvent) => Effect.andThen(Effect.sync(() => e.formData), log())}>g</form> // @error MissingDependency
const SaveFails = () => <form action={boom}>h</form> // @error UnhandledError
const SaveUrl = () => <form action="/save">i</form>
const Opaque = () => <button onClick={opaque}>d</button> // @error Unresolved

const App = () => (
  <main>
    <Needs />
    <Fails />
    <button
      onClick={boom} // @error UnhandledError
    >f</button>
    <Handled />
    <Opaque />
    <SaveNeeds />
    <SaveFails />
    <SaveUrl />
  </main>
)

export const run = (c: Element) => mount(<App />, { layer: Layer.empty, container: c })
