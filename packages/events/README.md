# @sleekstack/events

Events as `Schema.TaggedClass` instances, an in-process bus and listeners as Layers. A guide is at [`/docs/events`](../../apps/docs/content/docs/events.mdx); `apps/realworld/modules/shared/services/audit.layer.ts` is the example.

| Export                     | What it does                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| `Events`, `EventBus`       | The bus's Tag: `publish(event)` and `subscribe(tag, listener)`                                   |
| `eventsLayer`              | An in-process `Events`: listeners run in the publisher's process, in order                       |
| `publish(event)`           | Runs the event's listeners; a failing listener is logged, never failing the publisher           |
| `listen(Event, handler)`   | A listener as a Layer, for a Layer File's default export                                        |
| `Event`, `EventClass`, `Listener` | An event, its class (a `Schema.TaggedClass`) and a listener's function                     |
