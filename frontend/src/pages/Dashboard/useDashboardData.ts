import { useQuery } from '@tanstack/react-query';
import Papa from 'papaparse';
import {
	DashboardData,
	DashboardSite,
	FinishedMoRow,
	MachineRow,
	MachineStatusRow,
	RemainingCapacityRow,
	ScannedRecordRow,
	ScheduleRow,
	StartedMoRow,
} from './types';

function publicUrl(path: string): string {
	const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
	return `${base}/${path.replace(/^\//, '')}`;
}

async function fetchCsv<T>(url: string): Promise<T[]> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
	const text = await res.text();
	const parsed = Papa.parse<T>(text, {
		header: true,
		skipEmptyLines: true,
		dynamicTyping: true,
	});
	return parsed.data as T[];
}

function toDate(v: unknown): Date | null {
	if (v == null || v === '') return null;
	const s = typeof v === 'string' ? v.replace(' ', 'T') : String(v);
	const d = new Date(s);
	return isNaN(d.getTime()) ? null : d;
}

export function useDashboardData(site: DashboardSite) {
	return useQuery<DashboardData>({
		queryKey: ['dashboard-data', site],
		queryFn: async () => {
			const base = publicUrl(`dashboard_data/${site}`);

			const [machinesRaw, remainingRaw, scheduleRaw, finishedRaw, startedRaw, statusRaw, scannedRaw] =
				await Promise.all([
					fetchCsv<MachineRow>(`${base}/df_machine.csv`),
					fetchCsv<RemainingCapacityRow>(`${base}/df_remaining_capacity.csv`),
					fetchCsv<Record<string, unknown>>(`${base}/df_schedule_final.csv`),
					fetchCsv<Record<string, unknown>>(`${base}/df_finished_mo.csv`),
					fetchCsv<Record<string, unknown>>(`${base}/df_started_mo.csv`),
					fetchCsv<MachineStatusRow>(`${base}/machine_status.csv`),
					fetchCsv<ScannedRecordRow>(`${base}/df_scanned_records.csv`),
				]);

			const scannedByMo = new Map<string, boolean>();
			for (const r of scannedRaw) {
				if (r?.mo == null) continue;
				scannedByMo.set(String(r.mo), Number(r.is_scanned) === 1);
			}

			const schedule: ScheduleRow[] = scheduleRaw.map((r) => {
				const start = toDate(r.start_time);
				const end = toDate(r.end_time);
				return {
					...(r as unknown as ScheduleRow),
					mo: String(r.mo ?? ''),
					machine_id: String(r.machine_id ?? ''),
					startDate: start ?? new Date(0),
					endDate: end ?? new Date(0),
				};
			});

			const finishedMos: FinishedMoRow[] = finishedRaw.map((r) => {
				const mo = String(r.mo ?? '');
				return {
					...(r as unknown as FinishedMoRow),
					mo,
					machine_id: String(r.machine_id ?? ''),
					finishDate: toDate(r.original_finish_time),
					isScanned: scannedByMo.get(mo) ?? false,
				};
			});

			const startedMos: StartedMoRow[] = startedRaw.map((r) => ({
				...(r as unknown as StartedMoRow),
				machine_id: String(r.machine_id ?? ''),
				manufacturing_no: String(r.manufacturing_no ?? ''),
				recordDate: toDate(r.record_datetime),
			}));

			return {
				site,
				loadedAt: new Date(),
				machines: machinesRaw.filter((m) => m.machine_id),
				remainingCapacity: remainingRaw.filter((m) => m.machine_id),
				schedule,
				finishedMos,
				startedMos,
				machineStatus: statusRaw.filter((m) => m.machine_id),
			};
		},
		staleTime: 60 * 1000,
		refetchOnWindowFocus: false,
	});
}
