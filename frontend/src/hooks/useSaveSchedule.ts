import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ScheduledMO, Machine, QueueMO } from '../pages/CHMScheduleApp/types';
import { scheduledMOsToCsvData } from '../pages/CHMScheduleApp/utils';
import api from '../client';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';
import {
	applyIdentityToEditedPath,
	applyLocationToScheduleDataPath,
	getScheduleLocationFromPathname,
} from '../utils/scheduleDataPaths';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails } from './useDataAppBySlug';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import usePlannerIdentity from './usePlannerIdentity';

interface SaveSchedulePayload {
	scheduledMOs: ScheduledMO[];
	machines: Machine[];
	queueMOs: QueueMO[]; // accepted for API compatibility; no longer persisted as a draft
}

const useSaveSchedule = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);
	const { identity } = usePlannerIdentity();

	return useMutation({
		mutationFn: async (payload: SaveSchedulePayload): Promise<null> => {
			// Multi-user: Save now writes a draft per planner identity so Kari and Mark do not
			// overwrite each other while editing concurrently. The shared unscheduled queue
			// (df_unscheduled_mos.csv) is **no longer** updated on Save — the backend derives
			// it on Finalize from machine deltas (see plan §6.2 step 6).
			if (!identity || identity === 'other') {
				throw new Error(
					'Cannot save schedule without a planner identity. Choose Kari or Mark from the planner chip.',
				);
			}

			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const baseEditPath = applyLocationToScheduleDataPath(
				dataAppDetails?.editPath ?? 'current_schedule/df_schedule_edited.csv',
				scheduleLocation,
			)!;
			const editPath = applyIdentityToEditedPath(baseEditPath, identity);

			// Prepare CSV content for the schedule only. Queue draft is intentionally not written.
			const scheduleCsvRows = scheduledMOsToCsvData(payload.scheduledMOs, payload.machines);
			const scheduleCsvContent = Papa.unparse(scheduleCsvRows, {
				header: true,
				skipEmptyLines: true,
			});

			const scheduleUploadResponse = await api.ArtifactsControllerApi.getUploadSignedUrl3(editPath);
			const scheduleUploadData = scheduleUploadResponse.data;

			if (!scheduleUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for edited schedule');
			}

			await axios.put(scheduleUploadData.signedUrl, scheduleCsvContent, {
				headers: {
					'Content-Type': 'text/csv',
					...scheduleUploadData.headers,
				},
			});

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
