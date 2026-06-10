import { test, expect, openScheduler } from './fixtures';

test('app boots and renders the Gantt with MO blocks', async ({ page }) => {
	await openScheduler(page, 'northfield');
	const blocks = page.locator('[data-testid="mo-block"]');
	expect(await blocks.count()).toBeGreaterThan(0);
});
