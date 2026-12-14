// The browser imports follow from the same entry. Resolve Node diagnostics only on the server path.
export const traceRealtime = (channel: string, event: string) => {
  const diagnostics = globalThis.process?.getBuiltinModule?.('node:diagnostics_channel')
  if (diagnostics?.hasSubscribers('sleekstack.realtime')) {
    diagnostics.channel('sleekstack.realtime').publish({ channel, event })
  }
}
