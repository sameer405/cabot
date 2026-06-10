import { defineConfig, devices } from '@playwright/test';

// E2E tests run against the LOCAL stack (vite :5173 + LOCAL_MODE backend :8000).
// Start it first (see e2e/README.md). The webServer block reuses an already-running
// dev server rather than spawning one, since the backend must come up separately.
export default defineConfig({
	testDir: './e2e',
	timeout: 60_000,
	expect: { timeout: 15_000 },
	fullyParallel: false,
	workers: 1,
	reporter: [['list']],
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'yarn dev',
		url: 'http://localhost:5173',
		reuseExistingServer: true,
		timeout: 30_000,
	},
});
