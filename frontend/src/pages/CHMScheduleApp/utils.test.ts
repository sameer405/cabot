import { describe, it, expect } from 'vitest';

import { ScheduledMO } from './types';
import { getMoMonthName, normalizeMoKey, parsePrintedFlag, clearPrintedForMos } from './utils';

// Build a minimal ScheduledMO for the printed-flag tests. clearPrintedForMos only reads
// `originalMo` and `printed`, so a partial object cast is enough and keeps the tests focused.
const mo = (originalMo: string, printed: boolean, id = originalMo): ScheduledMO =>
	({ id, originalMo, printed } as unknown as ScheduledMO);

// ── BUG-003: MO month label uses release month (batch column), not scheduled date ──
describe('getMoMonthName (BUG-003)', () => {
	const july = new Date('2026-07-15T10:00:00');

	it('uses the batch release month, not the scheduled date', () => {
		// June MO (batch 2026-04-23) scheduled into July must still read its release month.
		expect(getMoMonthName({ batch: '20260423' }, july)).toBe('April');
		expect(getMoMonthName({ batch: '20260526' }, july)).toBe('May');
		expect(getMoMonthName({ batch: '20260601' }, july)).toBe('June');
	});

	it('accepts numeric batch and pandas float-string formatting', () => {
		expect(getMoMonthName({ batch: 20260526 }, july)).toBe('May');
		expect(getMoMonthName({ batch: '20260601.0' }, july)).toBe('June');
	});

	it('also reads the spec field name set_batch', () => {
		expect(getMoMonthName({ set_batch: '20260823' }, july)).toBe('August');
	});

	it('falls back to the scheduled date when batch is 0 / missing / blank', () => {
		expect(getMoMonthName({ batch: 0 }, july)).toBe('July');
		expect(getMoMonthName({ batch: '' }, july)).toBe('July');
		expect(getMoMonthName({}, july)).toBe('July');
		expect(getMoMonthName(undefined, july)).toBe('July');
	});

	it('falls back to the scheduled date when batch encodes an impossible month', () => {
		expect(getMoMonthName({ batch: '20261301' }, july)).toBe('July'); // month 13
		expect(getMoMonthName({ batch: '20260023' }, july)).toBe('July'); // month 00
		expect(getMoMonthName({ batch: '2026' }, july)).toBe('July'); // wrong shape
	});

	it('returns empty string when neither batch nor a fallback date is available', () => {
		expect(getMoMonthName({ batch: 0 }, undefined)).toBe('');
		expect(getMoMonthName(undefined, undefined)).toBe('');
	});
});

// ── MO id normalization (join key shared by schedule + status table) ──
describe('normalizeMoKey', () => {
	it('strips a trailing run of decimal zeros and trims', () => {
		expect(normalizeMoKey('3457076')).toBe('3457076');
		expect(normalizeMoKey('3457076.0')).toBe('3457076');
		expect(normalizeMoKey('3457076.00')).toBe('3457076');
		expect(normalizeMoKey(3457076)).toBe('3457076');
		expect(normalizeMoKey('  3457076  ')).toBe('3457076');
	});

	it('leaves a non-zero decimal intact and handles nullish input', () => {
		expect(normalizeMoKey('3457076.5')).toBe('3457076.5');
		expect(normalizeMoKey(null)).toBe('');
		expect(normalizeMoKey(undefined)).toBe('');
	});
});

// ── parsePrintedFlag: BUG-009 relies on the ERP's "1.0" string coercing to true ──
describe('parsePrintedFlag', () => {
	it('treats 1 / "1.0" / true / yes as printed', () => {
		expect(parsePrintedFlag('1.0')).toBe(true);
		expect(parsePrintedFlag(1)).toBe(true);
		expect(parsePrintedFlag(true)).toBe(true);
		expect(parsePrintedFlag('yes')).toBe(true);
	});

	it('treats blank / 0 / none / nan as not printed', () => {
		expect(parsePrintedFlag('')).toBe(false);
		expect(parsePrintedFlag('0')).toBe(false);
		expect(parsePrintedFlag('0.0')).toBe(false);
		expect(parsePrintedFlag('none')).toBe(false);
		expect(parsePrintedFlag('nan')).toBe(false);
		expect(parsePrintedFlag(undefined)).toBe(false);
	});
});

// ── BUG-009: cross-machine move clears printed across ALL segments of an MO ──
describe('clearPrintedForMos (BUG-009 multi-segment regression)', () => {
	// MO 3457076 split into 4 Gantt segments (changeover/run/downtime/run): distinct ids,
	// one shared originalMo. Moving any segment cross-machine must un-print all four.
	const splitMO = (): ScheduledMO[] => [
		mo('3457076', true, '3457076'),
		mo('3457076', true, '3457076-1'),
		mo('3457076', true, '3457076-2'),
		mo('3457076', true, '3457076-3'),
		mo('3460999', true, '3460999'), // an unrelated printed MO
	];

	it('flips every segment that shares the moved MO number', () => {
		const out = clearPrintedForMos(splitMO(), new Set(['3457076']));
		const seg = out.filter((m) => normalizeMoKey(m.originalMo) === '3457076');
		expect(seg).toHaveLength(4);
		expect(seg.every((m) => m.printed === false)).toBe(true);
	});

	it('leaves MOs that were not moved untouched', () => {
		const out = clearPrintedForMos(splitMO(), new Set(['3457076']));
		const other = out.find((m) => m.originalMo === '3460999');
		expect(other?.printed).toBe(true);
	});

	it('matches across float-string vs int formatting of the MO number', () => {
		const mos = [mo('3457076.0', true), mo('3457076', true)];
		const out = clearPrintedForMos(mos, new Set(['3457076']));
		expect(out.every((m) => m.printed === false)).toBe(true);
	});

	it('flips multiple invalidated MOs at once (bulk move)', () => {
		const out = clearPrintedForMos(splitMO(), new Set(['3457076', '3460999']));
		expect(out.every((m) => m.printed === false)).toBe(true);
	});

	it('returns the same array reference when no keys are given', () => {
		const input = splitMO();
		expect(clearPrintedForMos(input, new Set())).toBe(input);
	});

	it('does not clone rows that are already un-printed or unmatched', () => {
		const input = [mo('3457076', false), mo('3460999', true)];
		const out = clearPrintedForMos(input, new Set(['3457076']));
		expect(out[0]).toBe(input[0]); // already false → untouched reference
		expect(out[1]).toBe(input[1]); // unmatched → untouched reference
	});
});
