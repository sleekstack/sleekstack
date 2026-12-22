/**
 * jsdom lays nothing out: every element is 0px tall, which a virtualized list cannot place. After a jsdom window is
 * installed, this gives each virtualized row (`[data-index]`) a height and the window room for all of them, so every
 * row of the infinite global feed is in view.
 */
export const layOutRows = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-index') ? 100 : 0
    },
  })
  Object.assign(window, { innerHeight: 1_000_000 })
}
