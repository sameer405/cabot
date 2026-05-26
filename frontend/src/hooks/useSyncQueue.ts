import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';

import api from '../client';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { IDataAppDetails, QUERY_KEY_DATAAPP_BY_SLUG } from './useDataAppBySlug';

type CSVRow = Record<string, string>;

export interface SyncQueueResult {
	/** Raw queue CSV rows from server's authoritative df_unscheduled_mo.csv */
	serverQueueRows: CSVRow[];
	/** Raw final-schedule CSV rows from server (used to detect "pushed back from my machines") */
	serverFinalRows: CSVRow[];
}

/**
 * Pull the latest authoritative queue + final from the server so the caller can
 * reconcile their local Edit-Mode state against it. This is the "Sync Queue"
 * minimum-version: queue panel only — other planners' machine views stay stale
 * until Finalize, by design.
 */
const useSyncQueue = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	return useMutation({
		mutationFn: async (): Promise<SyncQueueResult> => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);

			const queuePath = applyLocationToScheduleDataPath(
				dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
				scheduleLocation,
			)!;
			const finalPath = applyLocationToScheduleDataPath(
				dataAppDetails?.path ?? 'current_schedule/df_schedule_final.csv',
				scheduleLocation,
			)!;

			const [queueUrlResp, finalUrlResp] = await Promise.all([
				api.ArtifactsControllerApi.getDownloadSignedUrl1(queuePath),
				api.ArtifactsControllerApi.getDownloadSignedUrl1(finalPath),
			]);

			if (!queueUrlResp.data?.signedUrl) throw new Error('Could not get queue download URL.');
			if (!finalUrlResp.data?.signedUrl) throw new Error('Could not get final download URL.');

			const [queueCsv, finalCsv] = await Promise.all([
				axios.get(queueUrlResp.data.signedUrl, {
					responseType: 'text',
					headers: { ...queueUrlResp.data.headers, 'Access-Control-Allow-Origin': '*' },
				}),
				axios.get(finalUrlResp.data.signedUrl, {
					responseType: 'text',
					headers: { ...finalUrlResp.data.headers, 'Access-Control-Allow-Origin': '*' },
				}),
			]);

			const queueParsed = Papa.parse<CSVRow>(queueCsv.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (h) => h.trim(),
			});
			const finalParsed = Papa.parse<CSVRow>(finalCsv.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (h) => h.trim(),
			});

			return {
				serverQueueRows: queueParsed.data,
				serverFinalRows: finalParsed.data,
			};
		},
		mutationKey: ['sync-queue'],
		onError: (error) => {
			console.error('Error syncing queue:', error);
		},
	});
};

export default useSyncQueue;
