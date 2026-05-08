import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../client';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails } from './useDataAppBySlug';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

interface ResetScheduleResult {
	scheduledData: CSVRow[];
	unscheduledData: CSVRow[];
}

const useResetSchedule = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	return useMutation({
		mutationFn: async (): Promise<ResetScheduleResult> => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const intermediatePath = applyLocationToScheduleDataPath(
				dataAppDetails?.modifyPath ?? 'current_schedule/df_schedule_intermediate.csv',
				scheduleLocation
			)!;
			const editPath = applyLocationToScheduleDataPath(
				dataAppDetails?.editPath ?? 'current_schedule/df_schedule_edited.csv',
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

			// Step 1: Download the intermediate schedule CSV and unscheduled MOs CSV in parallel
			const [scheduleDownloadResponse, unscheduledDownloadResponse] = await Promise.all([
				api.ArtifactsControllerApi.getDownloadSignedUrl1(intermediatePath),
				api.ArtifactsControllerApi.getDownloadSignedUrl1(unscheduledMoPath),
			]);

			if (!scheduleDownloadResponse?.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for intermediate schedule');
			}

			if (!unscheduledDownloadResponse?.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs');
			}

			// Step 2: Download both CSV files in parallel
			const [scheduleCsvContent, unscheduledCsvContent] = await Promise.all([
				axios.get(scheduleDownloadResponse.data.signedUrl, {
					responseType: 'text',
					headers: { ...scheduleDownloadResponse.data.headers, 'Access-Control-Allow-Origin': '*' },
				}),
				axios.get(unscheduledDownloadResponse.data.signedUrl, {
				responseType: 'text',
					headers: { ...unscheduledDownloadResponse.data.headers, 'Access-Control-Allow-Origin': '*' },
				}),
			]);

			if (!scheduleCsvContent?.data) {
				throw new Error('No CSV data received from intermediate schedule');
			}

			if (!unscheduledCsvContent?.data) {
				throw new Error('No CSV data received from unscheduled MOs');
			}

			// Step 3: Upload both files - schedule to edited path, unscheduled to temp path
			const [scheduleUploadResponse, unscheduledUploadResponse] = await Promise.all([
				api.ArtifactsControllerApi.getUploadSignedUrl3(editPath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMosTempPath),
			]);

			if (!scheduleUploadResponse?.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for edited schedule');
			}

			if (!unscheduledUploadResponse?.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs temp file');
			}

			// Step 4: Upload both files in parallel
			await Promise.all([
				axios.put(scheduleUploadResponse.data.signedUrl, scheduleCsvContent.data, {
					headers: {
						'Content-Type': 'text/csv',
						...scheduleUploadResponse.data.headers,
					},
				}),
				axios.put(unscheduledUploadResponse.data.signedUrl, unscheduledCsvContent.data, {
				headers: {
					'Content-Type': 'text/csv',
						...unscheduledUploadResponse.data.headers,
				},
				}),
			]);

			// Step 5: Parse both CSV files
			const scheduledParsedData = Papa.parse<CSVRow>(scheduleCsvContent.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			const unscheduledParsedData = Papa.parse<CSVRow>(unscheduledCsvContent.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			return {
				scheduledData: scheduledParsedData.data,
				unscheduledData: unscheduledParsedData.data,
			};
		},
		mutationKey: ['reset-schedule'],
		onError: (error) => {
			console.error('Error resetting schedule:', error);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] });
			console.log('Schedule reset successfully');
		},
	});
};

export default useResetSchedule;
