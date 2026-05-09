// CSV row shapes (raw from papaparse, kept loose).

export type DashboardSite = 'northfield' | 'waterbury';

export interface MachineRow {
	machine_id: string;
	location: string;
	set: string;
	machine_config: string;
	config_id: string;
	start_date: string;
	end_date: string;
}

export interface RemainingCapacityRow {
	machine_id: string;
	remaining_days: number;
}

export interface ScheduleRow {
	mo: string;
	machine_id: string;
	seq: number;
	start_time: string;
	end_time: string;
	duration_minutes: number;
	sku: string;
	style_color: string;
	style_size: string;
	style: string;
	product_family: string;
	ordered_qty: number;
	program: string;
	location: string;
	config_id: string;
	event_status: string; // 'scheduled' | 'running'
	event_type: string; // 'run' | 'downtime' | 'changeover_size' | 'changeover_color' | 'changeover_style'
	schedule_logic: string;
	legacy_id: string;
	batch: string;
	priority: number;
	set_id: string;
	duration_minutes_total: number;
	day_of_week: string;
	// derived in client
	startDate: Date;
	endDate: Date;
}

export interface FinishedMoRow {
	mo: string;
	machine_id: string;
	sku: string;
	product_family: string;
	ordered_qty: number;
	program: string;
	location: string;
	config_id: string;
	batch: string;
	legacy_id: string;
	schedule_logic: string;
	original_start_time: string;
	original_finish_time: string;
	finishDate: Date | null;
	// Joined from df_scanned_records.csv; defaults to false when no record exists.
	isScanned: boolean;
}

export interface ScannedRecordRow {
	mo: string;
	original_finish_time: string;
	is_scanned: number;
}

export interface StartedMoRow {
	machine_id: string;
	manufacturing_no: string;
	target_pieces: number;
	completed_pieces: number;
	machine_status: number;
	last_cycle: number;
	record_datetime: string;
	remaining_pieces: number;
	remaining_time_seconds: number;
	expected_finish_time: string;
	progress_pct: number;
	original_start_time: string;
	recordDate: Date | null;
}

export interface MachineStatusRow {
	machine_id: string;
	manufacturing_no: string;
	target_pieces: number;
	completed_pieces: number;
	machine_status: number;
	last_cycle: number;
	record_datetime: string;
}

export interface DashboardData {
	site: DashboardSite;
	loadedAt: Date;
	machines: MachineRow[];
	remainingCapacity: RemainingCapacityRow[];
	schedule: ScheduleRow[];
	finishedMos: FinishedMoRow[];
	startedMos: StartedMoRow[];
	machineStatus: MachineStatusRow[];
}

export type LookbackWindow = '24h' | '3d' | '7d';
export type FutureWindow = '24h' | '3d' | '7d';

export const WINDOW_HOURS: Record<LookbackWindow, number> = {
	'24h': 24,
	'3d': 72,
	'7d': 168,
};

export const SITE_LABEL: Record<DashboardSite, string> = {
	northfield: 'Northfield',
	waterbury: 'Waterbury',
};

export const SITE_FACILITY_CODE: Record<DashboardSite, string> = {
	northfield: 'NFLD',
	waterbury: 'WTBY',
};
