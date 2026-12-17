// @vitest-environment jsdom
import { makeAtomStore } from '@sleekstack/core'
import { mount, type Mounted } from '@sleekstack/ui'
import { jsx as rawJsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Layer, Schema } from 'effect'
import { afterEach, expect, it } from 'vitest'
import { type Form, useForm } from '../index'

const jsx = (type: any, props: any) => rawJsx(type, props)
const flush = () => new Promise((r) => setTimeout(r, 0))
const Login = Schema.Struct({ email: Schema.String.check(Schema.isMinLength(1)) })

let mounted: Mounted | undefined
afterEach(async () => {
  await mounted?.dispose()
  document.body.replaceChildren()
})

it('sends the Draft as it is, shows pending while it runs, and fails with the SchemaError of an invalid Draft', async () => {
  const sent: Array<typeof Login.Type> = []
  const gate = Effect.runSync(Deferred.make<void>())
  let form!: Form<typeof Login.Type, string, never, never>
  const Form = function* () {
    form = yield* useForm(Login, { email: '' }, (value) =>
      Effect.as(
        Effect.andThen(
          Effect.sync(() => sent.push(value)),
          Deferred.await(gate),
        ),
        'ok',
      ),
    )
    return jsx('form', { action: form.submit, children: `${form.outcome._tag}:${form.pending}` })
  }
  const container = document.body.appendChild(document.createElement('div'))
  const store = makeAtomStore()
  mounted = await mount(jsx(Form, {}), { layer: Layer.empty, container, store })
  const submit = async () => {
    container.querySelector('form')!.requestSubmit()
    await flush()
  }

  await submit()
  expect([container.textContent, sent]).toEqual(['Failure:false', []])

  store.set(form.draft.field('email'), 'ada@x.io')
  await submit()
  expect([container.textContent, sent]).toEqual(['Failure:true', [{ email: 'ada@x.io' }]])
  await Effect.runPromise(Deferred.succeed(gate, undefined))
  await flush()
  // Each run passed a new `initial`, equal to the first: the edited Draft kept its edits.
  expect([container.textContent, store.get(form.draft.field('email'))]).toEqual(['Success:false', 'ada@x.io'])
})
