import { useMutation } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import api from '../client';
import { useLocation } from 'react-router-dom';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { IDataAppDetails, QUERY_KEY_DATAAPP_BY_SLUG } from './useDataAppBySlug';

const useExportUnscheduledMos = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	return useMutation({
		mutationFn: async () => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const csvPath = applyLocationToScheduleDataPath(
				dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
				scheduleLocation
			)!;

			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(csvPath);
			if (!data?.signedUrl) {
				throw new Error('No signed URL returned for unscheduled MO export');
			}

			const response = await axios.get(data.signedUrl, {
				responseType: 'blob',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			const blob = response.data;
			const url = window.URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.setAttribute('download', 'unscheduled.csv');
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			window.URL.revokeObjectURL(url);
		},
	});
};

export default useExportUnscheduledMos;
