import { defineConfig } from 'vitest/config';

// Dedicated config so the unit tests don't pull in the DataApp's vite base/proxy setup.
// These are pure-logic tests (no DOM), so the node environment is enough.
export default defineConfig({
	test: {
		environment: 'node',
		globals: true,
		include: ['src/**/*.test.ts'],
	},
});
