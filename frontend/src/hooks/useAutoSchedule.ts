import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { ScheduleFacilityCode } from '../utils/scheduleLocation';
import { FASTAPI_BASE_URL } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';
import { PLANNER_IDENTITY_LABEL } from '../utils/constants';
import usePlannerIdentity from './usePlannerIdentity';

export const enum UseAutoScheduleQueryKeys {
	AutoSchedule = 'autoSchedule',
}

// One matching step per run — no more "Run All". The customer controls each
// pass explicitly. step1=SKU, step2=style-color, step3=style-size, step4=product-family.
export type AutoScheduleMode = 'step1' | 'step2' | 'step3' | 'step4';

type AutoScheduleInput = {
	mode: AutoScheduleMode;
	location: ScheduleFacilityCode;
	/** Machine set to scope the run to. When set, only that set's machines move. */
	setId: string;
};

const stepNumber = (mode: AutoScheduleMode): number => Number(mode.replace('step', ''));

const siteFromLocation = (location: ScheduleFacilityCode): 'nfld' | 'wtby' =>
	location === ScheduleFacilityCode.WTBY ? 'wtby' : 'nfld';

const useAutoSchedule = () => {
	const queryClient = useQueryClient();
	const { identity } = usePlannerIdentity();

	return useMutation({
		mutationKey: [UseAutoScheduleQueryKeys.AutoSchedule],
		mutationFn: async (input: AutoScheduleInput) => {
			// Single FastAPI call replaces the old "run one RC project per step"
			// pipeline. The site is in the path; step + set_id + person go in the body.
			const site = siteFromLocation(input.location);
			const token = getToken();
			const schedulePerson = identity && identity !== 'other' ? PLANNER_IDENTITY_LABEL[identity] : undefined;

			const { data } = await axios.post(
				`${FASTAPI_BASE_URL}/api/v1/autoschedule/${site}`,
				{ step: stepNumber(input.mode), set_id: input.setId, schedule_person: schedulePerson },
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

export default useAutoSchedule;
