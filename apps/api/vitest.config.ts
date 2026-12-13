import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // One database, tests run sequentially and each file starts from a clean seed.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
  },
})
