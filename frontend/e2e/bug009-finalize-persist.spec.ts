import { cpSync, copyFileSync, readFileSync, readdirSync, rmSync, mkdtempSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';

import { test, expect, movePrintedMOCrossMachine, dataPath, normalizeMo } from './fixtures';

// BUG-009 (persistence): after a cross-machine move is FINALIZED, the backend recipe must
// flip is_printed=0 for the moved MO in mo_status_1.csv (the ERP-owned status table). This
// runs the full stack in LOCAL_MODE (finalize writes to local data/, never to RC) and
// asserts the on-disk file actually changed — proving the flip persists beyond the session.
//
// The data dir is snapshotted and restored so the test is repeatable and leaves the local
// pulled artifacts untouched.

const SITE = 'northfield' as const;

const norm = (v: string) => (v.trim().endsWith('.0') ? v.trim().slice(0, -2) : v.trim());

// Parse mo_status_1.csv → Map<normalizedMo, normalizedIsPrinted> and the count printed.
function readMoStatus(): { byMo: Map<string, string>; printedCount: number } {
	const csv = readFileSync(dataPath(SITE, 'mo_status_1.csv'), 'utf-8');
	const lines = csv.split('\n').filter(Boolean);
	const header = lines[0].split(',');
	const iMo = header.indexOf('mo');
	const iPrinted = header.indexOf('is_printed');
	const byMo = new Map<string, string>();
	let printedCount = 0;
	for (let i = 1; i < lines.length; i++) {
		const c = lines[i].split(',');
		const mo = normalizeMo(c[iMo] ?? '');
		if (!mo) continue;
		const printed = norm(c[iPrinted] ?? '');
		byMo.set(mo, printed);
		if (printed === '1') printedCount++;
	}
	return { byMo, printedCount };
}

let backupDir: string;
const srcDir = () => dirname(dataPath(SITE, 'mo_status_1.csv'));

test.beforeAll(() => {
	// Snapshot the whole site data dir (finalize rewrites final/intermediate/edited/mo_status
	// AND pandas-reformats every row). We restore exactly afterward so the test is repeatable
	// and the locally-pulled artifacts are left byte-identical.
	backupDir = mkdtempSync(join(tmpdir(), 'cabot-nfld-'));
	cpSync(srcDir(), backupDir, { recursive: true });
});

test.afterAll(() => {
	// Restore in place: overwrite each file from the snapshot and remove any file finalize
	// created (e.g. df_schedule_edited_kari.csv). We deliberately DON'T rmSync the directory —
	// the dev server serves these files live on every request, and deleting+recreating the dir
	// races with the next test's data fetch through the proxy.
	const dir = srcDir();
	const backupFiles = new Set(readdirSync(backupDir));
	for (const f of backupFiles) copyFileSync(join(backupDir, f), join(dir, f));
	for (const f of readdirSync(dir)) if (!backupFiles.has(f)) unlinkSync(join(dir, f));
	rmSync(backupDir, { recursive: true, force: true });
});

test('BUG-009 (northfield): Finalize persists is_printed=0 to mo_status_1.csv', async ({ page }) => {
	const before = readMoStatus();
	expect(before.printedCount).toBeGreaterThan(100); // sanity: data has printed MOs

	// Accept the window.confirm() that Finalize raises.
	page.on('dialog', (dialog) => dialog.accept());

	const { mo } = await movePrintedMOCrossMachine(page, SITE, 'kari');
	expect(before.byMo.get(normalizeMo(mo))).toBe('1'); // the moved MO was printed on disk

	// Finalize → uploads the edited schedule + POSTs to the backend, which flips is_printed.
	await page.getByRole('button', { name: /^Finalize$/ }).click();
	await expect(page.getByText(/finalized successfully/i)).toBeVisible({ timeout: 45_000 });

	// The on-disk status table must now show the moved MO as un-printed, and ONLY that MO
	// should have changed (selective flip, not a blanket wipe).
	const after = readMoStatus();
	expect(after.byMo.get(normalizeMo(mo))).not.toBe('1');
	expect(before.printedCount - after.printedCount).toBe(1);
});
