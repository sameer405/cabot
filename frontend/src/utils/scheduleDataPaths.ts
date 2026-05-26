import { ScheduleSite } from './scheduleLocation';
import { PlannerIdentity } from './constants';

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

// ────────────────────────────────────────────────────────────────────────────
// Per-planner draft path
// ────────────────────────────────────────────────────────────────────────────
//
// Multi-user editing namespaces Save drafts by planner identity so Kari and
// Mark do not overwrite each other's `df_schedule_edited.csv` while editing
// concurrently. Inserts `_<identity>` immediately before the `.csv` suffix.
//
//   current_schedule_northfield/df_schedule_edited.csv
//     + identity = "kari"
//   → current_schedule_northfield/df_schedule_edited_kari.csv
//
// If the path already contains an identity suffix (idempotent) or does not
// end in `.csv`, it is returned unchanged.

const IDENTITY_SUFFIX_RE = /_(kari|mark|other)\.csv$/i;

export const applyIdentityToEditedPath = (
	path: string,
	identity: PlannerIdentity,
): string => {
	if (IDENTITY_SUFFIX_RE.test(path)) return path;
	if (!/\.csv$/i.test(path)) return path;
	return path.replace(/\.csv$/i, `_${identity}.csv`);
};
