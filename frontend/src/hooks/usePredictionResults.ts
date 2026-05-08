import { useQuery, UseQueryResult, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';

import api from '../client';
import axios from 'axios';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails } from './useDataAppBySlug';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

export const QUERY_KEY_PREDICTION_RESULTS = 'predictionResults';
const usePredictionResults = (isModifyMode: boolean = false): UseQueryResult<CSVRow[], unknown> => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
	const csvPath = applyLocationToScheduleDataPath(
		dataAppDetails?.path ?? 'current_schedule/df_schedule_final.csv',
		scheduleLocation
	)!;
	const intermediatePath = applyLocationToScheduleDataPath(
		dataAppDetails?.modifyPath ?? 'current_schedule/df_schedule_intermediate.csv',
		scheduleLocation
	)!;

	return useQuery({
		queryKey: [QUERY_KEY_PREDICTION_RESULTS, isModifyMode, scheduleLocation],
		queryFn: async () => {
			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(
				isModifyMode ? intermediatePath : csvPath,
			);

			if (!data?.signedUrl) {
				throw new Error('No data returned from the API');
			}

			const response = await axios.get(data?.signedUrl!, {
				responseType: 'text',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			if (!response?.data) {
				throw new Error('No CSV data received');
			}

			// Parse CSV string to JSON array
			const parsedData = Papa.parse<CSVRow>(response.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			// Return the parsed JSON array directly
			return parsedData.data;
		},
		refetchInterval: isModifyMode ? undefined : 5 * 60 * 1000,
		refetchOnReconnect: true,
		refetchOnMount: 'always',
		staleTime: isModifyMode ? undefined : 0,
	});
};

export default usePredictionResults;
