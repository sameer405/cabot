const SCHEDULE_SITE_STORAGE_KEY = 'cabot.chm.scheduleSite';

/** URL path segment and schedule artifact folder suffix (`current_schedule_<site>/`). */
export enum ScheduleSite {
	Northfield = 'northfield',
	Waterbury = 'waterbury',
}

function isScheduleSite(value: string): value is ScheduleSite {
	return (Object.values(ScheduleSite) as string[]).includes(value);
}

/** Last selected schedule facility; defaults to Northfield if missing or invalid. */
export function getPersistedScheduleSite(): ScheduleSite {
	try {
		const raw = localStorage.getItem(SCHEDULE_SITE_STORAGE_KEY);
		if (raw && isScheduleSite(raw)) {
			return raw;
		}
	} catch {
		// localStorage unavailable (e.g. private mode)
	}
	return ScheduleSite.Northfield;
}

export function persistScheduleSite(site: ScheduleSite): void {
	try {
		localStorage.setItem(SCHEDULE_SITE_STORAGE_KEY, site);
	} catch {
		// ignore quota / access errors
	}
}

/** Facility codes from CSV / machine config prefixes. */
export enum ScheduleFacilityCode {
	NFLD = 'NFLD',
	WTBY = 'WTBY',
}

export const SCHEDULE_SITE_LABEL: Record<ScheduleSite, string> = {
	[ScheduleSite.Northfield]: 'Northfield',
	[ScheduleSite.Waterbury]: 'Waterbury',
};

export function scheduleSitePath(site: ScheduleSite): string {
	return `/${site}`;
}

export function initialFacilityCodesForPage(site: ScheduleSite | undefined): ScheduleFacilityCode[] {
	if (site === ScheduleSite.Northfield) return [ScheduleFacilityCode.NFLD];
	if (site === ScheduleSite.Waterbury) return [ScheduleFacilityCode.WTBY];
	return [ScheduleFacilityCode.NFLD];
}
