import { useQuery, UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';
import axios from 'axios';

import api from '../client';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { parsePrintedFlag } from '../pages/CHMScheduleApp/utils';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

export const QUERY_KEY_MO_STATUS = 'moStatus';

/**
 * Normalizes an MO identifier so the schedule's `originalMo` and the status
 * table's `mo` join regardless of float-vs-int string formatting. pandas may
 * serialize an MO number as "3436507.0"; the schedule carries "3436507".
 */
export const normalizeMoKey = (value: unknown): string =>
	String(value ?? '')
		.trim()
		.replace(/\.0+$/, '');

/**
 * Loads the MO-status sync table (`mo_status_1.csv`) for the current site and
 * returns a Map<mo, isPrinted>.
 *
 * Tony's ERP sets `is_printed` once a work order's tickets have printed; the
 * schedule grid surfaces that as the corner-fold "PRINTED" badge. The flag is
 * NOT a column on the schedule CSV — it lives in this separate status table —
 * so we load it here and join by MO id in CHMScheduleApp.
 *
 * mo_status_1.csv columns: mo, is_sent, last_sent, is_printed, last_printed,
 * m3_status, is_scheduled, last_scheduled, is_received. `is_printed` arrives as
 * the string "1.0"; parsePrintedFlag handles the float-string coercion.
 *
 * The file is global (identical in both factory folders); joining by MO id
 * scopes it to whatever MOs are on the current board. Pure display layer — it
 * never writes any schedule CSV.
 */
const useMOStatus = (): UseQueryResult<Map<string, boolean>, unknown> => {
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	// Resolves to e.g. `current_schedule_northfield/mo_status_1.csv`.
	const statusPath = applyLocationToScheduleDataPath('current_schedule/mo_status_1.csv', scheduleLocation);

	return useQuery({
		queryKey: [QUERY_KEY_MO_STATUS, scheduleLocation],
		enabled: Boolean(statusPath),
		queryFn: async () => {
			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(statusPath!);

			if (!data?.signedUrl) {
				throw new Error('No signed URL returned for mo_status_1.csv');
			}

			const response = await axios.get(data.signedUrl, {
				responseType: 'text',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			if (!response?.data) {
				throw new Error('No mo_status_1.csv data received');
			}

			const parsed = Papa.parse<CSVRow>(response.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			const printedByMo = new Map<string, boolean>();
			for (const row of parsed.data) {
				const mo = normalizeMoKey(row.mo);
				if (!mo) continue;
				printedByMo.set(mo, parsePrintedFlag(row.is_printed));
			}

			return printedByMo;
		},
		staleTime: 5 * 60 * 1000,
		refetchOnReconnect: true,
		refetchOnMount: 'always',
	});
};

export default useMOStatus;
