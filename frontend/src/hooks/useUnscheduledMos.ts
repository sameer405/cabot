import { useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';

import api from '../client';
import axios from 'axios';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { IDataAppDetails, QUERY_KEY_DATAAPP_BY_SLUG } from './useDataAppBySlug';

type CSVRow = Record<string, string>;

export const QUERY_KEY_UNSCHEDULED_MOS = 'unscheduledMos';

const useUnscheduledMos = (): UseQueryResult<CSVRow[], unknown> => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
	const csvPath = applyLocationToScheduleDataPath(
		dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
		scheduleLocation
	)!;

	return useQuery({
		queryKey: [QUERY_KEY_UNSCHEDULED_MOS, csvPath, scheduleLocation],
		queryFn: async () => {
			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(csvPath);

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
		staleTime: 0,
		refetchOnMount: 'always',
	});
};

export default useUnscheduledMos;
