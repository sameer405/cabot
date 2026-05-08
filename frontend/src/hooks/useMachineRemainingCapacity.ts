import { useQuery, useQueryClient, UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';
import axios from 'axios';

import api from '../client';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { IDataAppDetails, QUERY_KEY_DATAAPP_BY_SLUG } from './useDataAppBySlug';

type CSVRow = Record<string, string>;
export const QUERY_KEY_MACHINE_REMAINING_CAPACITY = 'machineRemainingCapacity';

const useMachineRemainingCapacity = (): UseQueryResult<CSVRow[], unknown> => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);
	const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
	const candidatePaths = applyLocationToScheduleDataPath(
		dataAppDetails?.remainingCapacityPath ?? 'current_schedule/df_remaining_capacity.csv',
		scheduleLocation
	)!;

	return useQuery({
		queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY, candidatePaths, scheduleLocation],
		queryFn: async () => {

			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(candidatePaths);
			if (!data?.signedUrl) {
				throw new Error('No data returned from the API');
			}

			const response = await axios.get(data.signedUrl, {
				responseType: 'text',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			const parsedData = Papa.parse<CSVRow>(response.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			return parsedData.data;
		},
		staleTime: 0,
		refetchOnMount: 'always',
		refetchOnReconnect: true,
		refetchInterval: 5 * 60 * 1000,
	});
};

export default useMachineRemainingCapacity;
