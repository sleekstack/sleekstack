import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // The Postgres tests each drop every table of the one database they share.
    fileParallelism: false,
  },
})
