import { defineConfig } from 'vitest/config'

// The default environment is Node. Component tests opt into jsdom with a
// `// @vitest-environment jsdom` comment.
export default defineConfig({
  test: {
    setupFiles: ['tests/setup.ts'],
  },
})
