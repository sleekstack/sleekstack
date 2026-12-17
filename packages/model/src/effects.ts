import { Effect } from 'effect'

const GeneratorFunction = Object.getPrototypeOf(function* () {}).constructor
const effectful = new WeakSet<object>()

/**
 * Replaces each generator method on `proto`'s chain, down to `base`, with one that runs it as an Effect (`Effect.fn`,
 * spanned `<prefix>.<method>`, or `<class>.<method>`), once per prototype, so `super` reaches the Effect too.
 */
export const asEffects = (proto: object, base: object, prefix?: string): void => {
  for (let p = proto; p && p !== base && !effectful.has(p); p = Object.getPrototypeOf(p)) {
    effectful.add(p)
    for (const name of Object.getOwnPropertyNames(p)) {
      const d = Object.getOwnPropertyDescriptor(p, name)!
      if (name !== 'constructor' && d.value?.constructor === GeneratorFunction)
        Object.defineProperty(p, name, { ...d, value: Effect.fn(`${prefix ?? p.constructor.name}.${name}`)(d.value) })
    }
  }
}
