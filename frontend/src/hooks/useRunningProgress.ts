import { useQuery, UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';
import axios from 'axios';

import api from '../client';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { normalizeMoKey } from './useMOStatus';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

export interface RunningProgress {
	/** Pairs/pieces completed so far on the running machine. */
	completed: number;
	/** Target pairs/pieces for the running MO. */
	target?: number;
}

export const QUERY_KEY_RUNNING_PROGRESS = 'runningProgress';

/**
 * Loads the live machine-progress sync (`df_running_progress.csv`) for the
 * current site and returns a Map<manufacturing_no, RunningProgress>.
 *
 * The 5-minute sync reports how far each *currently running* machine has gotten
 * on its active MO. The schedule card shows this as the "completed / total"
 * pair count; without it the completed side renders as a dash. Only running MOs
 * appear here (~268 of the schedule's MOs) — future MOs are filled with 0 at
 * the join site, per Fuge's spec.
 *
 * df_running_progress.csv columns: machine_id, manufacturing_no, target_pieces,
 * completed_pieces, machine_status, last_cycle, record_datetime,
 * remaining_pieces, remaining_time_seconds, expected_finish_time, progress_pct.
 *
 * The file is global (identical in both factory folders); joining by MO id
 * scopes it to the current board. Pure display layer — never writes a CSV.
 */
const useRunningProgress = (): UseQueryResult<Map<string, RunningProgress>, unknown> => {
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	// Resolves to e.g. `current_schedule_northfield/df_running_progress.csv`.
	const progressPath = applyLocationToScheduleDataPath(
		'current_schedule/df_running_progress.csv',
		scheduleLocation,
	);

	return useQuery({
		queryKey: [QUERY_KEY_RUNNING_PROGRESS, scheduleLocation],
		enabled: Boolean(progressPath),
		queryFn: async () => {
			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(progressPath!);

			if (!data?.signedUrl) {
				throw new Error('No signed URL returned for df_running_progress.csv');
			}

			const response = await axios.get(data.signedUrl, {
				responseType: 'text',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			if (!response?.data) {
				throw new Error('No df_running_progress.csv data received');
			}

			const parsed = Papa.parse<CSVRow>(response.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			const progressByMo = new Map<string, RunningProgress>();
			for (const row of parsed.data) {
				const mo = normalizeMoKey(row.manufacturing_no);
				if (!mo) continue;

				const completedRaw = String(row.completed_pieces ?? '').trim();
				// A present-but-empty value means "no reading" — skip it so the card keeps
				// its dash rather than showing a misleading 0.
				if (completedRaw === '' || completedRaw.toLowerCase() === 'none') continue;
				const completed = Number(completedRaw);
				if (Number.isNaN(completed)) continue;

				const targetRaw = String(row.target_pieces ?? '').trim();
				const target = targetRaw === '' ? undefined : Number(targetRaw);

				progressByMo.set(mo, {
					completed,
					target: target !== undefined && !Number.isNaN(target) ? target : undefined,
				});
			}

			return progressByMo;
		},
		staleTime: 5 * 60 * 1000,
		refetchOnReconnect: true,
		refetchOnMount: 'always',
	});
};

export default useRunningProgress;
