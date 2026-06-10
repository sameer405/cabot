import { readFileSync } from 'fs';
import { resolve } from 'path';

import { test as base, expect, Page } from '@playwright/test';

export type Site = 'northfield' | 'waterbury';

export const normalizeMo = (v: string) => v.trim().replace(/\.0+$/, '');

export function dataPath(site: Site, file: string): string {
	// Playwright runs with cwd = frontend/; data lives at <repo>/data.
	return resolve(process.cwd(), `../data/current_schedule_${site}/${file}`);
}

// Machines owned by a planner (df_machine.primary_user) — a move must stay within scope.
export function machinesOwnedBy(site: Site, user: string): string[] {
	const csv = readFileSync(dataPath(site, 'df_machine.csv'), 'utf-8');
	const lines = csv.split('\n').filter(Boolean);
	const header = lines[0].split(',');
	const iMachine = header.indexOf('machine_id');
	const iUser = header.indexOf('primary_user');
	const owned: string[] = [];
	for (let i = 1; i < lines.length; i++) {
		const c = lines[i].split(',');
		if ((c[iUser] ?? '').trim() === user) owned.push((c[iMachine] ?? '').trim());
	}
	return owned;
}

// The app uses MemoryRouter and reads the schedule site + planner identity from
// localStorage on mount, so we must seed those BEFORE the app boots. addInitScript
// runs in the page context before any app code on every navigation.
async function seed(page: Page, site: Site, identity: 'kari' | 'mark') {
	await page.addInitScript(
		([s, id]) => {
			localStorage.setItem('cabot.chm.scheduleSite', s);
			localStorage.setItem('cabot.chm.plannerIdentity', id);
			localStorage.setItem('token', 'e2e-local-mode'); // backend ignores it in LOCAL_MODE
		},
		[site, identity],
	);
}

/**
 * Boot the scheduler for a site and wait until the Gantt has rendered MO blocks.
 */
export async function openScheduler(page: Page, site: Site, identity: 'kari' | 'mark' = 'kari') {
	await seed(page, site, identity);
	await page.goto('/');
	await page.locator('[data-testid="mo-block"]').first().waitFor({ state: 'attached', timeout: 45_000 });
}

export interface MoveResult {
	mo: string;
	sourceMachine: string;
	targetMachine: string;
}

/**
 * As `identity`, enter Edit Mode, pick a printed + runnable + selectable MO on an owned
 * machine, and move it to a different owned machine via the bulk "Add to Machine" flow
 * (same cross-machine code path as drag, but deterministic). Confirms the printed
 * reschedule dialog. Returns the moved MO number and the source/target machines.
 */
export async function movePrintedMOCrossMachine(
	page: Page,
	site: Site,
	identity: 'kari' | 'mark' = 'kari',
): Promise<MoveResult> {
	const owned = machinesOwnedBy(site, identity);
	expect(owned.length).toBeGreaterThan(1);

	await openScheduler(page, site, identity);
	await page.getByRole('button', { name: /Edit Mode/i }).click();
	await page.locator('[data-testid="mo-block"]').first().waitFor({ state: 'attached' });
	// Entering Edit Mode remounts blocks as @hello-pangea/dnd Draggables (view mode has none) —
	// let the library register them before interacting.
	await page.waitForTimeout(1200);

	const candidate = await page.evaluate((ownedList) => {
		const blocks = Array.from(document.querySelectorAll('[data-testid="mo-block"]')) as HTMLElement[];
		for (const b of blocks) {
			const mo = b.getAttribute('data-mo') || '';
			const machine = b.getAttribute('data-machine') || '';
			const printed = b.getAttribute('data-printed') === 'true';
			const event = b.getAttribute('data-event') || '';
			const past = b.getAttribute('data-past') === 'true';
			const locked = b.getAttribute('data-locked') === 'true';
			const hasCheckbox = !!b.querySelector('input[type="checkbox"]');
			if (printed && event === 'run' && !past && !locked && hasCheckbox && mo && ownedList.includes(machine)) {
				return { mo, machine };
			}
		}
		return null;
	}, owned);

	expect(candidate, 'no selectable printed run MO on an owned machine is currently rendered').not.toBeNull();
	const { mo, machine: sourceMachine } = candidate!;

	// Pick a target machine that is CURRENTLY RENDERED (on the visible Gantt page) so the moved
	// MO's block stays observable in the DOM — otherwise an off-page target makes the move
	// invisible to assertions. Fall back to any owned machine if needed.
	const renderedOwned: string[] = await page.evaluate((ownedList) => {
		const set = new Set<string>();
		for (const e of Array.from(document.querySelectorAll('[data-testid="mo-block"]')) as HTMLElement[]) {
			const m = e.getAttribute('data-machine') || '';
			if (ownedList.includes(m)) set.add(m);
		}
		return [...set];
	}, owned);
	const targetMachine = renderedOwned.find((m) => m !== sourceMachine) ?? owned.find((m) => m !== sourceMachine)!;
	expect(targetMachine).toBeTruthy();

	await page
		.locator(`[data-testid="mo-block"][data-mo="${mo}"][data-machine="${sourceMachine}"]`)
		.first()
		.getByRole('checkbox')
		.first()
		.click();

	await page.getByRole('button', { name: /Add to Machine/i }).click();
	const combo = page.getByRole('combobox').last();
	await combo.click();
	await combo.fill(targetMachine);
	await page.getByRole('option', { name: new RegExp(`^${targetMachine}\\b`) }).first().click();
	await page.getByRole('button', { name: /^Move MOs?$/ }).click();
	await page.getByRole('button', { name: /Reschedule anyway/i }).click();

	return { mo, sourceMachine, targetMachine };
}

export const test = base;
export { expect };
