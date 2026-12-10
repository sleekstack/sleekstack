import { Data, Effect, Layer } from 'effect'
import { el, mount } from '@sleekstack/ui'

class Denied extends Data.TaggedError('Denied')<{}> {}

export const bare = (c: Element) => mount(Effect.fail(new Denied()) as Effect.Effect<ReturnType<typeof el>, Denied>, { layer: Layer.empty, container: c }) // @error UnhandledError
