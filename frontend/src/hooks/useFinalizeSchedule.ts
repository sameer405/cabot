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
import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { getToken } from '../utils/helpers';
import { FASTAPI_BASE_URL, getFastapiSite } from '../utils/fastapiConfig';
import usePlannerIdentity from './usePlannerIdentity';
import { PLANNER_IDENTITY_LABEL } from '../utils/constants';

interface FinalizeSchedulePayload {
	scheduledMOs: ScheduledMO[];
	machines: Machine[];
	queueMOs: QueueMO[]; // accepted for API parity; backend derives the queue from machine deltas
	// MO numbers whose printed ticket was invalidated by a cross-machine move this session.
	// The backend sets is_printed=0 for these in mo_status_1.csv so the flip persists (BUG-009).
	reprintMos?: string[];
}

export interface DuplicateMoDescriptor {
	mo: string;
	scheduled_on: string;
}

/**
 * Thrown by the Finalize mutation when the backend rejects with HTTP 409 because
 * the caller tried to schedule MOs that are already on another planner's machine.
 * Caught by the page so it can open the conflict modal instead of showing a toast.
 */
export class FinalizeConflictError extends Error {
	readonly duplicates: DuplicateMoDescriptor[];
	constructor(duplicates: DuplicateMoDescriptor[]) {
		super('Finalize rejected — duplicate MOs detected');
		this.name = 'FinalizeConflictError';
		this.duplicates = duplicates;
	}
}

const useFinalizeSchedule = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);
	const { identity, getMyMachineIdList } = usePlannerIdentity();

	return useMutation({
		mutationFn: async (payload: FinalizeSchedulePayload): Promise<void> => {
			// Multi-user finalize:
			//   1. Upload the caller's draft to `edited_<identity>.csv` (no pre-writes
			//      to intermediate/final/unscheduled — backend owns those).
			//   2. POST with machine_id_list + unscheduled_mos_path so the backend can
			//      filter, conflict-check, merge, and derive the shared queue.
			//   3. Translate HTTP 409 into a typed FinalizeConflictError.

			if (!identity || identity === 'other') {
				throw new Error(
					'Cannot finalize schedule without a planner identity. Choose Kari or Mark from the planner chip.',
				);
			}
			if (!scheduleLocation) {
				throw new Error('Cannot finalize: no schedule site context.');
			}

			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const finalPath = applyLocationToScheduleDataPath(
				dataAppDetails?.path ?? 'current_schedule/df_schedule_final.csv',
				scheduleLocation,
			)!;
			const intermediatePath = applyLocationToScheduleDataPath(
				dataAppDetails?.modifyPath ?? 'current_schedule/df_schedule_intermediate.csv',
				scheduleLocation,
			)!;
			const baseEditPath = applyLocationToScheduleDataPath(
				dataAppDetails?.editPath ?? 'current_schedule/df_schedule_edited.csv',
				scheduleLocation,
			)!;
			const editPath = applyIdentityToEditedPath(baseEditPath, identity);
			const downtimePath = applyLocationToScheduleDataPath(
				dataAppDetails?.downtimePath ?? 'current_schedule/df_schedule_downtime.csv',
				scheduleLocation,
			)!;
			const unscheduledMosPath = applyLocationToScheduleDataPath(
				dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
				scheduleLocation,
			)!;
			// mo_status_1.csv carries is_printed (joined read-only by useMOStatus). When the
			// caller moved printed MOs cross-machine, the backend flips is_printed=0 here so the
			// invalidation outlives the session (BUG-009).
			const moStatusPath = applyLocationToScheduleDataPath(
				'current_schedule/mo_status_1.csv',
				scheduleLocation,
			)!;

			// Compute the caller's machine_id_list from their permission scope intersected with
			// the machines actually present on this site. The backend will only touch these.
			const allMachineIds = payload.machines.map((m) => m.id);
			const machineIdList = getMyMachineIdList(scheduleLocation, allMachineIds);

			if (machineIdList.length === 0) {
				throw new Error(
					'No machines in your edit scope for this site. Switch planner identity to one that owns machines here.',
				);
			}

			// Step 1: upload the caller's edited draft (latest in-memory state).
			const scheduleCsvRows = scheduledMOsToCsvData(payload.scheduledMOs, payload.machines);
			const scheduleCsvContent = Papa.unparse(scheduleCsvRows, {
				header: true,
				skipEmptyLines: true,
			});

			const editUploadResponse = await api.ArtifactsControllerApi.getUploadSignedUrl3(editPath);
			const editUploadData = editUploadResponse.data;
			if (!editUploadData?.signedUrl) {
				throw new Error('No signed URL returned from the API for the edited schedule draft.');
			}
			await axios.put(editUploadData.signedUrl, scheduleCsvContent, {
				headers: {
					'Content-Type': 'text/csv',
					...editUploadData.headers,
				},
			});

			// Step 2: ask the backend to finalize. Backend conflict-checks, merges,
			// and derives the shared queue.
			const site = getFastapiSite(scheduleLocation);
			const token = getToken();
			try {
				const response = await axios.post(
					`${FASTAPI_BASE_URL}/api/v1/schedule/${site}/finalize`,
					{
						edited_schedule_path: editPath,
						downtime_path: downtimePath,
						intermediate_path: intermediatePath,
						final_path: finalPath,
						machine_id_list: machineIdList,
						unscheduled_mos_path: unscheduledMosPath,
						// is_printed → 0 for MOs moved across machines (BUG-009). Backend no-ops
						// when reprint_mos is empty, so the path is harmless on normal finalizes.
						mo_status_path: moStatusPath,
						reprint_mos: payload.reprintMos ?? [],
						schedule_person: PLANNER_IDENTITY_LABEL[identity],
						// Layer 3: backend releases all of this planner's claims after a
						// successful finalize. Identity comes from the same usePlannerIdentity
						// store the rest of the multi-user code uses.
						planner_id: identity,
					},
					{
						headers: {
							'Content-Type': 'application/json',
							...(token ? { Authorization: `Bearer ${token}` } : {}),
						},
					},
				);
				// Some endpoints emit NaN in JSON; normalise to null before parsing.
				const responseText = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
				JSON.parse(responseText.replace(/:\s*NaN\b/g, ': null'));
			} catch (err) {
				if (axios.isAxiosError(err) && err.response?.status === 409) {
					const detail = (err.response.data as { detail?: { duplicates?: DuplicateMoDescriptor[] } })?.detail;
					throw new FinalizeConflictError(detail?.duplicates ?? []);
				}
				throw err;
			}

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] }),
			]);
		},
		mutationKey: ['finalize-schedule'],
		onError: (error) => {
			// Conflict errors are handled by the caller (modal). Log everything else.
			if (!(error instanceof FinalizeConflictError)) {
				console.error('Error finalizing schedule:', error);
			}
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] });
			console.log('Schedule finalized successfully');
		},
	});
};

export default useFinalizeSchedule;
