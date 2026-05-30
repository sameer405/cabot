import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { ScheduleFacilityCode } from '../utils/scheduleLocation';
import { FASTAPI_BASE_URL } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';

type RollbackInput = {
	location: ScheduleFacilityCode;
};

const siteFromLocation = (location: ScheduleFacilityCode): 'nfld' | 'wtby' =>
	location === ScheduleFacilityCode.WTBY ? 'wtby' : 'nfld';

// Single-step undo for the most recent auto-schedule run. The backend restores
// the `.backup` snapshot taken right before that run wrote.
const useRollbackAutoSchedule = () => {
	const queryClient = useQueryClient();

	return useMutation({
		mutationKey: ['rollbackAutoSchedule'],
		mutationFn: async (input: RollbackInput) => {
			const site = siteFromLocation(input.location);
			const token = getToken();

			const { data } = await axios.post(
				`${FASTAPI_BASE_URL}/api/v1/autoschedule/${site}/rollback`,
				{},
				{
					headers: {
						'Content-Type': 'application/json',
						...(token ? { Authorization: `Bearer ${token}` } : {}),
					},
				},
			);

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] }),
			]);

			return data;
		},
	});
};

export default useRollbackAutoSchedule;
