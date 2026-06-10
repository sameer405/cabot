import { readFileSync } from 'fs';
import { resolve } from 'path';

import { test, expect, openScheduler, type Site } from './fixtures';

// BUG-003: the MO month label must show the RELEASE month (from the `batch` column, formatted
// YYYYMMDD) — not the scheduled month. We read the same CSV the app loads and cross-check the
// rendered labels. On Waterbury the visible board contains many MOs whose release month differs
// from their scheduled month, so the broad check there inherently exercises the regression; we
// also assert one such case explicitly.

const MONTHS = [
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
];

const normalize = (v: string) => v.trim().replace(/\.0+$/, '');

interface Row {
	mo: string;
	machine: string;
	batchMonth: string | null; // release month name
	startMonth: string | null; // scheduled month name
	start: string;
}

function loadRows(site: Site): Row[] {
	const csv = readFileSync(resolve(process.cwd(), `../data/current_schedule_${site}/df_schedule_final.csv`), 'utf-8');
	const lines = csv.split('\n').filter(Boolean);
	const h = lines[0].split(',');
	const iMo = h.indexOf('mo');
	const iMachine = h.indexOf('machine_id');
	const iStart = h.indexOf('start_time');
	const iBatch = h.indexOf('batch');
	const iEvent = h.indexOf('event_type');
	const out: Row[] = [];
	for (let i = 1; i < lines.length; i++) {
		const c = lines[i].split(',');
		if (c[iEvent] !== 'run') continue;
		const mo = normalize(c[iMo] ?? '');
		if (!mo) continue;
		const m = normalize(c[iBatch] ?? '').match(/^(\d{4})(\d{2})\d{2}$/);
		const batchMonth = m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? MONTHS[Number(m[2]) - 1] : null;
		const sm = (c[iStart] ?? '').match(/^\d{4}-(\d{2})-\d{2}/);
		const startMonth = sm ? MONTHS[Number(sm[1]) - 1] : null;
		out.push({ mo, machine: c[iMachine] ?? '', batchMonth, startMonth, start: c[iStart] ?? '' });
	}
	return out;
}

// Broad check on both sites: every rendered run-MO block's label equals its release month.
// If the app regressed to using the scheduled month, any discriminating MO on screen would
// mismatch — and Waterbury's visible board is full of them.
for (const site of ['northfield', 'waterbury'] as const) {
	test(`BUG-003 (${site}): every rendered MO label shows its release month`, async ({ page }) => {
		const byMo = new Map<string, string>();
		for (const r of loadRows(site)) if (r.batchMonth) byMo.set(r.mo, r.batchMonth);

		await openScheduler(page, site);
		const rendered = await page.$$eval('[data-testid="mo-block"]', (els) =>
			els.map((e) => ({ mo: e.getAttribute('data-mo') || '', month: e.getAttribute('data-mo-month') || '' })),
		);
		expect(rendered.length, 'no MO blocks rendered').toBeGreaterThan(0);

		const checked = rendered.filter((b) => byMo.has(normalize(b.mo)));
		const mismatches = checked
			.filter((b) => b.month !== byMo.get(normalize(b.mo)))
			.map((b) => `MO ${b.mo}: label "${b.month}" != release "${byMo.get(normalize(b.mo))}"`);
		expect(checked.length, 'no batch-bearing MO blocks rendered to verify').toBeGreaterThan(0);
		expect(mismatches, mismatches.slice(0, 5).join('\n')).toHaveLength(0);
	});
}

// Explicit discriminating proof on Waterbury (release month != scheduled month), so the suite
// always exercises the actual regression even if a site's default view happened to be uniform.
test('BUG-003: a release!=scheduled MO shows the RELEASE month (waterbury)', async ({ page }) => {
	const rows = loadRows('waterbury');
	const disc = rows.find(
		(r) => r.batchMonth && r.startMonth && r.batchMonth !== r.startMonth && r.start > '2026-06-11' && r.start < '2026-07-01',
	);
	expect(disc, 'no June-scheduled, non-June-release MO in waterbury to exercise BUG-003').toBeTruthy();

	await openScheduler(page, 'waterbury');
	await page.getByPlaceholder('Search scheduled MOs...').fill(disc!.machine);
	const block = page.locator(`[data-testid="mo-block"][data-mo="${disc!.mo}"]`).first();
	await block.waitFor({ state: 'attached', timeout: 30_000 });

	expect(disc!.batchMonth).not.toBe(disc!.startMonth); // sanity: genuinely discriminating
	expect(await block.getAttribute('data-mo-month')).toBe(disc!.batchMonth);
});
