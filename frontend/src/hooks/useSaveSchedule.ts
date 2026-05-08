import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ScheduledMO, Machine, QueueMO } from '../pages/CHMScheduleApp/types';
import { scheduledMOsToCsvData, queueMOsToCsvData } from '../pages/CHMScheduleApp/utils';
import api from '../client';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails } from './useDataAppBySlug';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';

interface SaveSchedulePayload {
	scheduledMOs: ScheduledMO[];
	machines: Machine[];
	queueMOs: QueueMO[];
}

const useSaveSchedule = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	return useMutation({
		mutationFn: async (payload: SaveSchedulePayload): Promise<null> => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const editPath = applyLocationToScheduleDataPath(
				dataAppDetails?.editPath ?? 'current_schedule/df_schedule_edited.csv',
				scheduleLocation
			)!;
			const unscheduledMosTempPath = applyLocationToScheduleDataPath(
				'current_schedule/df_unscheduled_mos_temp.csv',
				scheduleLocation
			)!;

			// Prepare CSV content
			const scheduleCsvRows = scheduledMOsToCsvData(payload.scheduledMOs, payload.machines);
			const scheduleCsvContent = Papa.unparse(scheduleCsvRows, {
				header: true,
				skipEmptyLines: true,
			});

			const queueCsvRows = queueMOsToCsvData(payload.queueMOs);
			const queueCsvContent = Papa.unparse(queueCsvRows, {
				header: true,
				skipEmptyLines: true,
			});

			// Get signed URLs for both paths simultaneously
			const [scheduleUploadResponse, queueUploadResponse] = await Promise.all([
				api.ArtifactsControllerApi.getUploadSignedUrl3(editPath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMosTempPath),
			]);

			const scheduleUploadData = scheduleUploadResponse.data;
			const queueUploadData = queueUploadResponse.data;

			if (!scheduleUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for edited schedule');
			}

			if (!queueUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs temp file');
			}

			// Upload both files simultaneously
			await Promise.all([
				axios.put(scheduleUploadData.signedUrl, scheduleCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...scheduleUploadData.headers,
					},
				}),
				axios.put(queueUploadData.signedUrl, queueCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...queueUploadData.headers,
					},
				}),
			]);

			return null;
		},
		mutationKey: ['save-schedule'],
		onError: (error) => {
			console.error('Error saving schedule:', error);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] });
			console.log('Schedule saved successfully');
		},
	});
};

export default useSaveSchedule;
