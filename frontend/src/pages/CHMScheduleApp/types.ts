import { ScheduleFacilityCode, ScheduleSite, SCHEDULE_SITE_LABEL } from '../../utils/scheduleLocation';

export { ScheduleFacilityCode, ScheduleSite, SCHEDULE_SITE_LABEL };
export type SchedulePageLocation = ScheduleSite;

export interface Machine {
	id: string;
	name: string;
	facility: string;
	set?: string;
	/** df_machine.primary_user — the planner who owns this machine ("kari" | "mark"). */
	owner?: string;
	config: string;
	status: string;
	locked: boolean;
}

export interface ScheduledMO {
	id: string;
	machineId: string;
	sku: string;
	style: string;
	color: string;
	size: string;
	quantity: number;
	priority: number;
	startTime: Date;
	endTime: Date;
	duration: number;
	locked: boolean;
	blockColor: string;
	event_type?: string;
	schedule_logic?: string; // Store schedule_logic from CSV (e.g., "step_0_existing")
	originalMo?: string; // Store original mo value from CSV to preserve it when saving
	originalSeq?: number; // Store original seq value from CSV
	originalSku?: string; // Store original SKU from CSV
	originalProgram?: string; // Store original program value from CSV
	originalConfigId?: string; // Store original full config_id from CSV (e.g., "NFLD_M07")
	durationMinutesTotal?: number; // Store total duration in minutes for the MO
	originalCsvRow?: Record<string, any>; // Store entire original CSV row to preserve all columns
	printed?: boolean;
	completedPairs?: number; // Pairs completed from 5-min machine sync; undefined until Fuge wires backend
}

export interface QueueMO {
	id: string;
	sku: string;
	legacyId?: string; // Store legacy_id from CSV
	style: string;
	color: string;
	size: string;
	quantity: number;
	priority: number;
	dueDate: Date;
	estimatedDuration: number;
	machineConfig: string;
	location?: string;
	originalMo?: string; // Store original mo value from CSV to preserve it when saving
	originalProductFamily?: string; // Store original product_family value from CSV
	originalProgram?: string; // Store original program value from CSV
	originalRunTime?: number; // Store original run_time in minutes from CSV
	originalLegacyId?: string; // Store original legacy_id value from CSV to preserve it when saving
	originalCsvRow?: Record<string, any>; // Store entire original CSV row to preserve all columns
}

export interface QueueFilter {
	priority: string | string[];
	set: string | string[];
	machineSeries: string | string[];
	machineConfig: string | string[];
	style: string | string[];
	color: string | string[];
	size: string | string[];
	remainingCapacityMin: number;
}

export interface Notification {
	id: number;
	type: 'warning' | 'error';
	message: string;
	time: string;
}

export interface Changeovers {
	total: number;
	style: number;
	color: number;
	size: number;
	perDay: number;
	perMonth: number;
	byLocation: Record<string, number>;
	byDay: Record<string, number>;
	byStyle: Record<string, number>;
}
