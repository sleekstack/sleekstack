/** @jsxImportSource @sleekstack/ui */
import type { Atom } from '@sleekstack/core'
import { useSetAtom } from '@sleekstack/ui'

/** A text input bound to a Draft field; `name` is the field a form posted without JavaScript sends. */
export const Field = function* ({
  value,
  name,
  placeholder,
  type = 'text',
}: {
  value: Atom.Writable<string>
  name?: string
  placeholder: string
  type?: 'text' | 'email' | 'password'
}) {
  const set = yield* useSetAtom(value)
  return (
    <fieldset class="form-group">
      <input
        class="form-control form-control-lg"
        type={type}
        name={name}
        placeholder={placeholder}
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
      />
    </fieldset>
  )
}
