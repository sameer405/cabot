import { test, expect, movePrintedMOCrossMachine } from './fixtures';

// BUG-009: moving an MO to a DIFFERENT machine invalidates its printed ticket, so the
// PRINTED badge must clear across ALL of that MO's Gantt segments. Drives the real bulk
// "Add to Machine" UI (same cross-machine code path as drag), then asserts every block
// sharing the moved MO number flips to data-printed="false" — without finalizing.
test('BUG-009 (northfield): cross-machine move clears PRINTED across all segments', async ({ page }) => {
	const { mo, targetMachine } = await movePrintedMOCrossMachine(page, 'northfield', 'kari');

	// The moved MO's segments must be rendered AND all un-printed (not vacuously absent).
	await expect
		.poll(
			async () =>
				page.evaluate((m) => {
					const segs = Array.from(
						document.querySelectorAll(`[data-testid="mo-block"][data-mo="${m}"]`),
					) as HTMLElement[];
					return { count: segs.length, anyPrinted: segs.some((s) => s.getAttribute('data-printed') === 'true') };
				}, mo),
			{ timeout: 15_000 },
		)
		.toEqual({ count: expect.any(Number), anyPrinted: false });

	const segCount = await page.locator(`[data-testid="mo-block"][data-mo="${mo}"]`).count();
	expect(segCount, 'moved MO has no rendered segments to verify').toBeGreaterThan(0);

	// The moved segment should now sit on the target machine.
	expect(
		await page.locator(`[data-testid="mo-block"][data-mo="${mo}"][data-machine="${targetMachine}"]`).count(),
	).toBeGreaterThan(0);
});
