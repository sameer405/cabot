import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ScheduledMO, Machine, QueueMO } from '../pages/CHMScheduleApp/types';
import { scheduledMOsToCsvData, queueMOsToCsvData } from '../pages/CHMScheduleApp/utils';
import api from '../client';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails } from './useDataAppBySlug';
import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { getToken } from '../utils/helpers';
import { FASTAPI_BASE_URL, getFastapiSite } from '../utils/fastapiConfig';

interface FinalizeSchedulePayload {
	scheduledMOs: ScheduledMO[];
	machines: Machine[];
	queueMOs: QueueMO[];
}

const useFinalizeSchedule = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	return useMutation({
		mutationFn: async (payload: FinalizeSchedulePayload): Promise<void> => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const finalPath = applyLocationToScheduleDataPath(
				dataAppDetails?.path ?? 'current_schedule/df_schedule_final.csv',
				scheduleLocation
			)!;
			const intermediatePath = applyLocationToScheduleDataPath(
				dataAppDetails?.modifyPath ?? 'current_schedule/df_schedule_intermediate.csv',
				scheduleLocation
			)!;
			const editPath = applyLocationToScheduleDataPath(
				dataAppDetails?.editPath ?? 'current_schedule/df_schedule_edit.csv',
				scheduleLocation
			)!;
			const downtimePath = applyLocationToScheduleDataPath(
				dataAppDetails?.downtimePath ?? 'current_schedule/df_schedule_downtime.csv',
				scheduleLocation
			)!;
			const unscheduledMoPath = applyLocationToScheduleDataPath(
				dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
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

			// Get signed URLs for all paths simultaneously
			// For Finalize: update both intermediate and final for scheduled MOs
			// and both temp and main for unscheduled MOs
			const [
				intermediateUploadResponse,
				finalUploadResponse,
				unscheduledTempUploadResponse,
				unscheduledMainUploadResponse,
			] = await Promise.all([
				api.ArtifactsControllerApi.getUploadSignedUrl3(intermediatePath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(finalPath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMosTempPath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMoPath),
			]);

			const intermediateUploadData = intermediateUploadResponse.data;
			const finalUploadData = finalUploadResponse.data;
			const unscheduledTempUploadData = unscheduledTempUploadResponse.data;
			const unscheduledMainUploadData = unscheduledMainUploadResponse.data;

			if (!intermediateUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for intermediate schedule');
			}

			if (!finalUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for final schedule');
			}

			if (!unscheduledTempUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs temp file');
			}

			if (!unscheduledMainUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs');
			}

			// Upload all files simultaneously
			// Update both intermediate and final for scheduled MOs
			// Update both temp and main for unscheduled MOs
			await Promise.all([
				axios.put(intermediateUploadData.signedUrl, scheduleCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...intermediateUploadData.headers,
					},
				}),
				axios.put(finalUploadData.signedUrl, scheduleCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...finalUploadData.headers,
					},
				}),
				axios.put(unscheduledTempUploadData.signedUrl, queueCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...unscheduledTempUploadData.headers,
					},
				}),
				axios.put(unscheduledMainUploadData.signedUrl, queueCsvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...unscheduledMainUploadData.headers,
					},
				}),
			]);

			const site = getFastapiSite(scheduleLocation);
			const token = getToken();
			const responseText = await axios.post(
				`${FASTAPI_BASE_URL}/api/v1/schedule/${site}/finalize`,
				{
					edited_schedule_path: editPath,
					downtime_path: downtimePath,
					intermediate_path: intermediatePath,
					final_path: finalPath,
				},
				{
					headers: {
						'Content-Type': 'application/json',
						...(token ? { Authorization: `Bearer ${token}` } : {}),
					},
				},
			).then((r) => {
				const text = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
				return text.replace(/:\s*NaN\b/g, ': null');
			});
			JSON.parse(responseText);

			await queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] });
		},
		mutationKey: ['finalize-schedule'],
		onError: (error) => {
			console.error('Error finalizing schedule:', error);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] });
			console.log('Schedule finalized successfully');
		},
	});
};

export default useFinalizeSchedule;
