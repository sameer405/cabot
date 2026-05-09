import { DashboardData, FinishedMoRow, ScheduleRow, WINDOW_HOURS, LookbackWindow, FutureWindow } from './types';

// Floor-floor SLA: pairs going from machine done → scan station shouldn't take longer than this.
// Within the window: orange/healthy buffer. Beyond it: red/worker probably forgot.
// Easy to tune later or expose as a setting.
export const UNSCANNED_HEALTHY_HOURS = 6;

export function formatNumber(n: number): string {
	if (!Number.isFinite(n)) return '–';
	return n.toLocaleString('en-US');
}

export function formatHours(minutes: number): string {
	if (!Number.isFinite(minutes) || minutes <= 0) return '0 h';
	const h = minutes / 60;
	if (h >= 100) return `${h.toFixed(0)} h`;
	if (h >= 10) return `${h.toFixed(1)} h`;
	return `${h.toFixed(2)} h`;
}

export function formatDateTime(d: Date | null | undefined): string {
	if (!d || isNaN(d.getTime())) return '–';
	return d.toLocaleString('en-US', {
		month: 'short',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	});
}

export function formatTime(d: Date | null | undefined): string {
	if (!d || isNaN(d.getTime())) return '–';
	return d.toLocaleString('en-US', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	});
}

export function formatDuration(seconds: number | null | undefined): string {
	if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '–';
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
}

/** Compute a "data now" from the most recent record we have so KPIs match the data snapshot. */
export function computeDataNow(data: DashboardData): Date {
	const candidates: number[] = [];
	for (const r of data.startedMos) {
		if (r.recordDate) candidates.push(r.recordDate.getTime());
	}
	for (const r of data.schedule) {
		if (r.event_status === 'running') candidates.push(r.startDate.getTime());
	}
	const maxTs = candidates.length ? Math.max(...candidates) : Date.now();
	return new Date(maxTs);
}

export function isChangeover(eventType: string | undefined): boolean {
	return !!eventType && eventType.startsWith('changeover');
}

export function changeoverKind(eventType: string): 'size' | 'color' | 'style' | null {
	if (eventType === 'changeover_size') return 'size';
	if (eventType === 'changeover_color') return 'color';
	if (eventType === 'changeover_style') return 'style';
	return null;
}

export interface LookbackBucket {
	machine_id: string;
	mosCompleted: number;
	qtyProduced: number;
	runMinutes: number;
	changeovers: number;
	// Finished MOs on this machine within the window, newest first.
	mos: FinishedMoRow[];
}

export function buildLookback(data: DashboardData, now: Date, window: LookbackWindow) {
	const windowStart = new Date(now.getTime() - WINDOW_HOURS[window] * 3600 * 1000);

	const finishedInWindow = data.finishedMos.filter(
		(r) => r.finishDate && r.finishDate >= windowStart && r.finishDate <= now,
	);

	const runInWindow = data.schedule.filter(
		(r) => r.event_type === 'run' && r.endDate >= windowStart && r.endDate <= now,
	);

	const changeoverInWindow = data.schedule.filter(
		(r) => isChangeover(r.event_type) && r.endDate >= windowStart && r.endDate <= now,
	);

	const buckets = new Map<string, LookbackBucket>();
	const ensure = (id: string): LookbackBucket => {
		let b = buckets.get(id);
		if (!b) {
			b = { machine_id: id, mosCompleted: 0, qtyProduced: 0, runMinutes: 0, changeovers: 0, mos: [] };
			buckets.set(id, b);
		}
		return b;
	};

	for (const r of finishedInWindow) {
		const b = ensure(r.machine_id);
		b.mosCompleted += 1;
		b.qtyProduced += Number(r.ordered_qty) || 0;
		b.mos.push(r);
	}
	for (const r of runInWindow) {
		const b = ensure(r.machine_id);
		b.runMinutes += Number(r.duration_minutes) || 0;
	}
	for (const r of changeoverInWindow) {
		const b = ensure(r.machine_id);
		b.changeovers += 1;
	}

	for (const b of buckets.values()) {
		b.mos.sort(
			(a, b2) => (b2.finishDate?.getTime() ?? 0) - (a.finishDate?.getTime() ?? 0),
		);
	}

	const totals = {
		mosCompleted: finishedInWindow.length,
		qtyProduced: finishedInWindow.reduce((acc, r) => acc + (Number(r.ordered_qty) || 0), 0),
		runMinutes: runInWindow.reduce((acc, r) => acc + (Number(r.duration_minutes) || 0), 0),
		changeovers: changeoverInWindow.length,
		changeoverByKind: {
			size: changeoverInWindow.filter((r) => r.event_type === 'changeover_size').length,
			color: changeoverInWindow.filter((r) => r.event_type === 'changeover_color').length,
			style: changeoverInWindow.filter((r) => r.event_type === 'changeover_style').length,
		},
		machinesActive: buckets.size,
	};

	const rows = Array.from(buckets.values()).sort((a, b) => b.qtyProduced - a.qtyProduced);

	return { totals, rows, windowStart };
}

export interface UnscannedMo {
	mo: string;
	machine_id: string;
	sku: string;
	ordered_qty: number;
	finishDate: Date;
	hoursSinceFinish: number;
	severity: 'healthy' | 'overdue';
}

/** All finished MOs that haven't been scanned yet. Sorted oldest-first (most overdue at top). */
export function buildUnscanned(data: DashboardData, now: Date): UnscannedMo[] {
	const out: UnscannedMo[] = [];
	for (const r of data.finishedMos) {
		if (r.isScanned) continue;
		if (!r.finishDate) continue;
		const hours = (now.getTime() - r.finishDate.getTime()) / 3600000;
		out.push({
			mo: r.mo,
			machine_id: r.machine_id,
			sku: r.sku,
			ordered_qty: Number(r.ordered_qty) || 0,
			finishDate: r.finishDate,
			hoursSinceFinish: hours,
			severity: hours >= UNSCANNED_HEALTHY_HOURS ? 'overdue' : 'healthy',
		});
	}
	out.sort((a, b) => b.hoursSinceFinish - a.hoursSinceFinish);
	return out;
}

export interface NowMachineCard {
	machine_id: string;
	config: string;
	state: 'running' | 'changeover' | 'down' | 'idle';
	statusCode: number | null;
	currentMo?: string;
	currentSku?: string;
	currentStyle?: string;
	currentColor?: string;
	currentSize?: string;
	target?: number;
	completed?: number;
	progressPct?: number;
	expectedFinish?: Date | null;
	startedAt?: Date | null;
	changeoverType?: 'size' | 'color' | 'style';
	changeoverFromTo?: string;
}

/** Builds a per-machine "now" view by joining machine_status, schedule (running rows) and started_mo. */
export function buildNow(data: DashboardData) {
	const facilityMachineIds = new Set(data.machines.map((m) => m.machine_id));

	// machine_status.csv may include both sites; filter to current site's machines.
	const statusByMachine = new Map<string, (typeof data.machineStatus)[number]>();
	for (const s of data.machineStatus) {
		if (facilityMachineIds.has(s.machine_id)) statusByMachine.set(s.machine_id, s);
	}

	// Latest started_mo record per machine (most recent record_datetime).
	const startedByMachine = new Map<string, (typeof data.startedMos)[number]>();
	for (const s of data.startedMos) {
		if (!facilityMachineIds.has(s.machine_id)) continue;
		const prev = startedByMachine.get(s.machine_id);
		if (!prev || (s.recordDate && prev.recordDate && s.recordDate > prev.recordDate)) {
			startedByMachine.set(s.machine_id, s);
		}
	}

	// Currently running schedule rows -> latest by event_status='running'
	const runningSchedule = data.schedule.filter((r) => r.event_status === 'running');
	const scheduleByMachine = new Map<string, (typeof data.schedule)[number]>();
	for (const r of runningSchedule) {
		const prev = scheduleByMachine.get(r.machine_id);
		// Choose the row with the latest startDate (likely the live one).
		if (!prev || r.startDate > prev.startDate) {
			scheduleByMachine.set(r.machine_id, r);
		}
	}

	const cards: NowMachineCard[] = data.machines.map((m) => {
		const status = statusByMachine.get(m.machine_id);
		const started = startedByMachine.get(m.machine_id);
		const sched = scheduleByMachine.get(m.machine_id);

		let state: NowMachineCard['state'] = 'idle';
		if (sched && isChangeover(sched.event_type)) state = 'changeover';
		else if (status && status.machine_status === 0 && started) state = 'running';
		else if (status && status.machine_status !== 0) state = 'down';

		const card: NowMachineCard = {
			machine_id: m.machine_id,
			config: m.machine_config,
			state,
			statusCode: status ? Number(status.machine_status) : null,
		};

		if (state === 'running' && started) {
			card.currentMo = started.manufacturing_no;
			card.target = Number(started.target_pieces) || 0;
			card.completed = Number(started.completed_pieces) || 0;
			card.progressPct = (Number(started.progress_pct) || 0) * (started.progress_pct > 1 ? 1 : 100);
			card.expectedFinish = started.expected_finish_time ? new Date(started.expected_finish_time) : null;
			card.startedAt = started.original_start_time ? new Date(started.original_start_time) : null;
			if (sched && sched.event_type === 'run') {
				card.currentSku = sched.sku;
				card.currentStyle = sched.style;
				card.currentColor = sched.style_color;
				card.currentSize = sched.style_size;
			}
		}
		if (state === 'changeover' && sched) {
			card.changeoverType = changeoverKind(sched.event_type) ?? undefined;
			card.currentSku = sched.sku;
			card.currentStyle = sched.style;
			card.currentColor = sched.style_color;
			card.currentSize = sched.style_size;
		}

		return card;
	});

	const counts = {
		running: cards.filter((c) => c.state === 'running').length,
		changeover: cards.filter((c) => c.state === 'changeover').length,
		down: cards.filter((c) => c.state === 'down').length,
		idle: cards.filter((c) => c.state === 'idle').length,
		total: cards.length,
	};

	return { cards, counts };
}

export interface UpcomingChangeover {
	id: string;
	machine_id: string;
	startDate: Date;
	endDate: Date;
	durationMinutes: number;
	kind: 'size' | 'color' | 'style';
	toMo: string;
	toSku: string;
	toStyle: string;
	toColor: string;
	toSize: string;
	fromMo: string | null;
	fromSku: string | null;
	fromStyle: string | null;
	fromColor: string | null;
	fromSize: string | null;
	fromEndDate: Date | null;
	machineConfig: string;
}

export interface FutureView {
	scheduledRunHours: number;
	scheduledMos: number;
	changeoverByKind: { size: number; color: number; style: number };
	upcoming: UpcomingChangeover[];
	idleMachines: { machine_id: string; remaining_days: number; nextEventAt: Date | null }[];
}

export function buildFuture(data: DashboardData, now: Date, window: FutureWindow): FutureView {
	const windowEnd = new Date(now.getTime() + WINDOW_HOURS[window] * 3600 * 1000);

	const scheduleInWindow = data.schedule.filter((r) => r.startDate >= now && r.startDate <= windowEnd);

	const runRows = scheduleInWindow.filter((r) => r.event_type === 'run');
	const changeoverRows = scheduleInWindow.filter((r) => isChangeover(r.event_type));

	const uniqueMos = new Set(runRows.map((r) => r.mo));

	// Build a per-machine sorted list of run rows so we can find the "from" run before each changeover.
	const runByMachine = new Map<string, ScheduleRow[]>();
	for (const r of data.schedule) {
		if (r.event_type !== 'run') continue;
		const arr = runByMachine.get(r.machine_id) ?? [];
		arr.push(r);
		runByMachine.set(r.machine_id, arr);
	}
	for (const arr of runByMachine.values()) {
		arr.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
	}

	const machineConfigById = new Map(data.machines.map((m) => [m.machine_id, m.machine_config]));

	const upcoming: UpcomingChangeover[] = changeoverRows
		.map((r): UpcomingChangeover | null => {
			const kind = changeoverKind(r.event_type);
			if (!kind) return null;
			const runs = runByMachine.get(r.machine_id) ?? [];
			let fromRun: ScheduleRow | null = null;
			for (const run of runs) {
				if (run.endDate <= r.startDate) fromRun = run;
				else break;
			}
			return {
				id: `${r.machine_id}::${r.startDate.toISOString()}::${r.event_type}`,
				machine_id: r.machine_id,
				startDate: r.startDate,
				endDate: r.endDate,
				durationMinutes: Number(r.duration_minutes) || 0,
				kind,
				toMo: r.mo,
				toSku: r.sku,
				toStyle: r.style,
				toColor: r.style_color,
				toSize: r.style_size,
				fromMo: fromRun?.mo ?? null,
				fromSku: fromRun?.sku ?? null,
				fromStyle: fromRun?.style ?? null,
				fromColor: fromRun?.style_color ?? null,
				fromSize: fromRun?.style_size ?? null,
				fromEndDate: fromRun?.endDate ?? null,
				machineConfig: machineConfigById.get(r.machine_id) ?? '',
			};
		})
		.filter((x): x is UpcomingChangeover => x !== null)
		.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

	// Idle machines: high remaining_days, sorted desc.
	const facilityIds = new Set(data.machines.map((m) => m.machine_id));
	const nextEventByMachine = new Map<string, Date>();
	for (const r of data.schedule) {
		if (!facilityIds.has(r.machine_id)) continue;
		if (r.startDate < now) continue;
		const prev = nextEventByMachine.get(r.machine_id);
		if (!prev || r.startDate < prev) nextEventByMachine.set(r.machine_id, r.startDate);
	}

	const idleMachines = data.remainingCapacity
		.filter((r) => Number(r.remaining_days) > 0)
		.map((r) => ({
			machine_id: r.machine_id,
			remaining_days: Number(r.remaining_days) || 0,
			nextEventAt: nextEventByMachine.get(r.machine_id) ?? null,
		}))
		.sort((a, b) => b.remaining_days - a.remaining_days);

	return {
		scheduledRunHours: runRows.reduce((acc, r) => acc + (Number(r.duration_minutes) || 0), 0) / 60,
		scheduledMos: uniqueMos.size,
		changeoverByKind: {
			size: changeoverRows.filter((r) => r.event_type === 'changeover_size').length,
			color: changeoverRows.filter((r) => r.event_type === 'changeover_color').length,
			style: changeoverRows.filter((r) => r.event_type === 'changeover_style').length,
		},
		upcoming,
		idleMachines,
	};
}

export type ScheduleRowLite = ScheduleRow;
