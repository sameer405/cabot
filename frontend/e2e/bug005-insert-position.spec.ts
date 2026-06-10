import { test, expect, openScheduler, machinesOwnedBy } from './fixtures';

// BUG-005: dragging an MO into the MIDDLE of a machine's sequence must INSERT it at the
// drop position — it must NOT jump to the start of the machine. This drives a real mouse
// drag (the only thing that reproduces the @hello-pangea/dnd geometry/index behavior) and
// checks the resulting time-order on that machine.

type Block = { mo: string; start: string; cx: number; leftX: number; cy: number };

async function runBlocksOn(page: import('@playwright/test').Page, machine: string): Promise<Block[]> {
	return page.evaluate((m) => {
		const els = Array.from(
			document.querySelectorAll(`[data-testid="mo-block"][data-machine="${m}"][data-event="run"]`),
		) as HTMLElement[];
		return els
			.map((e) => {
				const r = e.getBoundingClientRect();
				return {
					mo: e.getAttribute('data-mo') || '',
					start: e.getAttribute('data-start') || '',
					cx: r.left + r.width / 2,
					leftX: r.left + Math.min(8, r.width / 4),
					cy: r.top + r.height / 2,
				};
			})
			.sort((a, b) => a.start.localeCompare(b.start));
	}, machine);
}

test('BUG-005 (northfield): dragging an MO to a middle slot inserts there, not at the start', async ({ page }) => {
	const kari = new Set(machinesOwnedBy('northfield', 'kari'));
	await openScheduler(page, 'northfield', 'kari');
	await page.getByRole('button', { name: /Edit Mode/i }).click();
	await page.locator('[data-testid="mo-block"]').first().waitFor({ state: 'attached' });
	// Entering Edit Mode remounts blocks as @hello-pangea/dnd Draggables; give the library a
	// moment to register them before driving a drag (a real user pauses here too).
	await page.waitForTimeout(1200);

	// Find a Kari machine with >=4 rendered, draggable (not past/locked) run blocks.
	const machine = await page.evaluate((owned) => {
		const counts = new Map<string, number>();
		for (const e of Array.from(document.querySelectorAll('[data-testid="mo-block"][data-event="run"]')) as HTMLElement[]) {
			const m = e.getAttribute('data-machine') || '';
			if (!owned.includes(m)) continue;
			if (e.getAttribute('data-past') === 'true' || e.getAttribute('data-locked') === 'true') continue;
			counts.set(m, (counts.get(m) || 0) + 1);
		}
		for (const [m, c] of counts) if (c >= 4) return m;
		return null;
	}, [...kari]);
	expect(machine, 'no Kari machine has >=4 draggable run blocks rendered').not.toBeNull();

	const before = await runBlocksOn(page, machine!);
	const order0 = before.map((b) => b.mo);
	test.info().annotations.push({ type: 'order-before', description: order0.join(' , ') });

	// Drag the 4th block (index 3) and drop it onto the FIRST block (index 0). Dropping past
	// the first MO's start but before the second's means it should insert at position 1
	// (right after the first MO) — NOT jump to the front.
	const dragged = before[3];
	const target = before[0];

	await page.mouse.move(dragged.cx, dragged.cy);
	await page.mouse.down();
	await page.mouse.move(dragged.cx + 6, dragged.cy, { steps: 4 }); // cross drag threshold (pangea lift)
	await page.waitForTimeout(150);
	await page.mouse.move(target.cx, target.cy, { steps: 25 }); // move onto the first block
	await page.waitForTimeout(150);
	await page.mouse.move(target.cx, target.cy, { steps: 3 });
	await page.mouse.up();

	// Printed MOs prompt a reschedule confirmation.
	const confirm = page.getByRole('button', { name: /Reschedule anyway/i });
	if (await confirm.isVisible({ timeout: 3000 }).catch(() => false)) await confirm.click();

	await page.waitForTimeout(500);
	const after = await runBlocksOn(page, machine!);
	const order1 = after.map((b) => b.mo);
	test.info().annotations.push({ type: 'order-after', description: order1.join(' , ') });

	const newPos = order1.indexOf(dragged.mo);
	// Diagnostics so the run log shows exactly what happened.
	console.log('DRAGGED', dragged.mo, '| BEFORE', order0.join(','), '| AFTER', order1.join(','), '| newPos', newPos);

	// (1) The core BUG-005 symptom: the MO must NOT jump to the front of the machine.
	expect(newPos, `dragged MO ${dragged.mo} jumped to the start of ${machine} — BUG-005`).not.toBe(0);
	// (2) Dragged from index 3 toward the front → it should land at an earlier middle slot, not
	// stay put and not jump to the end.
	expect(newPos, 'dragged MO did not move toward the drop point').toBeLessThan(3);
	// (3) The other MOs keep their relative order — only the dragged one moved (no mass reshuffle).
	// Compare just the blocks present in BOTH snapshots (the rendered set can shift by an edge
	// block due to time-windowing during the drag); their relative order must be unchanged.
	const inBoth = (src: string[], other: string[]) =>
		src.filter((m) => m !== dragged.mo && other.includes(m));
	expect(inBoth(order1, order0), 'non-dragged MOs were reordered — BUG-005 mass-shift').toEqual(
		inBoth(order0, order1),
	);
});
