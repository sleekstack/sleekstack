/** @jsxImportSource @sleekstack/ui */
import type { Atom } from '@sleekstack/core'
import { useSetAtom } from '@sleekstack/ui'

/** A text input bound to a Draft field; `name` is the field a form posted without JavaScript sends. */
export const Field = function* ({
  value,
  name,
  placeholder,
  error,
  type = 'text',
}: {
  value: Atom.Writable<string>
  name?: string
  placeholder: string
  error?: string | undefined
  type?: 'text' | 'email' | 'password'
}) {
  const set = yield* useSetAtom(value)
  return (
    <fieldset class="form-group">
      <input
        class="form-control form-control-lg"
        type={type}
        name={name}
        aria-label={placeholder}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        placeholder={placeholder}
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
      />
      {error && (
        <p class="error-messages" id={`${name}-error`}>
          {error}
        </p>
      )}
    </fieldset>
  )
}
