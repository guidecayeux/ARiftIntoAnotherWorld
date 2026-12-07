import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'world-data', environment: 'node' },
});
