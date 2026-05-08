import { ScheduleSite } from './scheduleLocation';

export const getScheduleLocationFromPathname = (pathname: string): ScheduleSite | undefined => {
	if (pathname.startsWith(`/${ScheduleSite.Northfield}`)) {
		return ScheduleSite.Northfield;
	}
	if (pathname.startsWith(`/${ScheduleSite.Waterbury}`)) {
		return ScheduleSite.Waterbury;
	}
	return undefined;
};

const SCHEDULE_FOLDER_PREFIX = 'current_schedule';

const SITE_QUALIFIED = new RegExp(
	`${SCHEDULE_FOLDER_PREFIX}_(${ScheduleSite.Northfield}|${ScheduleSite.Waterbury})(/|$)`,
);

export const applyLocationToScheduleDataPath = (
	existing: string | undefined,
	location: ScheduleSite | undefined,
): string | undefined => {
	if (existing == null || existing === '') {
		return existing;
	}
	if (!location) {
		return existing;
	}
	if (SITE_QUALIFIED.test(existing)) {
		return existing;
	}
	const needle = `${SCHEDULE_FOLDER_PREFIX}/`;
	if (!existing.includes(needle)) {
		return existing;
	}
	return existing.split(needle).join(`${SCHEDULE_FOLDER_PREFIX}_${location}/`);
};
