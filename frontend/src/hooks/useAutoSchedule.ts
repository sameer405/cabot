import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '../client';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails, ProjectIdMapping, ProjectIdMappingKey } from './useDataAppBySlug';
import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { ScheduleFacilityCode } from '../utils/scheduleLocation';

export const enum UseAutoScheduleQueryKeys {
	AutoSchedule = 'autoSchedule',
}

const RUN_PROJECT_SETTLE_MS = 5000;

const RECIPE_QUEUE_INTERVAL_SEC = 5;
const RECIPE_QUEUE_POLL_MS = RECIPE_QUEUE_INTERVAL_SEC * 1000;

export type AutoScheduleMode = 'step1' | 'step2' | 'step3' | 'step4' | 'all';
type StepMode = Exclude<AutoScheduleMode, 'all'>;
const STEP_SEQUENCE: StepMode[] = ['step1', 'step2', 'step3', 'step4'];

type AutoScheduleInput = {
	mode: AutoScheduleMode;
	location: ScheduleFacilityCode;
};

const mappingKeyFromStep = (step: StepMode, location: ScheduleFacilityCode): ProjectIdMappingKey => {
	const prefix = location === ScheduleFacilityCode.NFLD ? 'northfield' : 'waterbury';
	const stepSuffix = (step.charAt(0).toUpperCase() + step.slice(1)) as 'Step1' | 'Step2' | 'Step3' | 'Step4';
	return `${prefix}${stepSuffix}` as ProjectIdMappingKey;
};

const pollRecipeQueue = (projectId: string): Promise<void> =>
	new Promise<void>((resolve, reject) => {
		const intervalId = setInterval(async () => {
			try {
				const response = await api.fetchResponse(
					async () => await api.DfsRunConfigGroupControllerV2Api.getRecipeQueue(projectId),
					false,
				);
				if (!response?.projectHasRunningRecipe) {
					clearInterval(intervalId);
					resolve();
				}
			} catch (e) {
				clearInterval(intervalId);
				reject(e);
			}
		}, RECIPE_QUEUE_POLL_MS);
	});

const useAutoSchedule = () => {
	const queryClient = useQueryClient();

	return useMutation({
		mutationKey: [UseAutoScheduleQueryKeys.AutoSchedule],
		mutationFn: async (input: AutoScheduleInput) => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const projectIdMapping = dataAppDetails?.projectIdMapping as ProjectIdMapping;

			const steps: StepMode[] = input.mode === 'all' ? STEP_SEQUENCE : [input.mode as StepMode];

			for (const step of steps) {
				const projectId = projectIdMapping[mappingKeyFromStep(step, input.location)];

				if (!projectId) {
					throw new Error(`Step ${step.replace('step', '')} is not yet configured on the backend`);
				}

				await api.ProjectControllerV2Api.runProject1(projectId, undefined, undefined, false);
				await new Promise((resolve) => setTimeout(resolve, RUN_PROJECT_SETTLE_MS));
				await pollRecipeQueue(projectId);
			}

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] }),
			]);
		},
	});
};

export default useAutoSchedule;
