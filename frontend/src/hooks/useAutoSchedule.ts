import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '../client';
import { QUERY_KEY_DATAAPP_BY_SLUG, IDataAppDetails, ProjectIdMapping } from './useDataAppBySlug';
import { QUERY_KEY_PREDICTION_RESULTS } from './usePredictionResults';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';
import { QUERY_KEY_MACHINE_REMAINING_CAPACITY } from './useMachineRemainingCapacity';
import { ScheduleFacilityCode } from '../utils/scheduleLocation';
import { ProjectIdMappingKey } from './useDataAppBySlug';

export const enum UseAutoScheduleQueryKeys {
	AutoSchedule = 'autoSchedule',
}

const RUN_PROJECT_SETTLE_MS = 5000;

const RECIPE_QUEUE_INTERVAL_SEC = 5;
const RECIPE_QUEUE_POLL_MS = RECIPE_QUEUE_INTERVAL_SEC * 1000;

export type AutoScheduleMode = 'primary' | 'normal';

type AutoScheduleInput = {
	mode: AutoScheduleMode;
	location: ScheduleFacilityCode;
};

const mappingKeyFromInput = (input: AutoScheduleInput): ProjectIdMappingKey => {
	if (input.location === ScheduleFacilityCode.NFLD) {
		if (input.mode === 'primary') {
			return 'northfieldPrimary';
		} else {
			return 'northfieldNormal';
		}
	} else {
		if (input.mode === 'primary') {
			return 'waterburyPrimary';
		} else {
			return 'waterburyNormal';
		}
	}
};

const getProjectContext = (projectIdMapping: ProjectIdMapping, input: AutoScheduleInput) => {
	const mappingKey = mappingKeyFromInput(input);
	const mappedProjectId = projectIdMapping[mappingKey];

	return {
		projectId: mappedProjectId,
	};
};

const useAutoSchedule = () => {
	const queryClient = useQueryClient();

	return useMutation({
		mutationKey: [UseAutoScheduleQueryKeys.AutoSchedule],
		mutationFn: async (input: AutoScheduleInput) => {
			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const projectIdMapping = dataAppDetails?.projectIdMapping as ProjectIdMapping;
			const { projectId } = getProjectContext(projectIdMapping, input);

			if (!projectId) {
				throw new Error(`Project ID is not mapped for (${input.location})`);
			}

			await api.ProjectControllerV2Api.runProject1(projectId, undefined, undefined, false);

			await new Promise((resolve) => setTimeout(resolve, RUN_PROJECT_SETTLE_MS));

			await new Promise<void>((resolve, reject) => {
				const intervalId = setInterval(async () => {
					try {
						const newResponse = await api.fetchResponse(
							async () => await api.DfsRunConfigGroupControllerV2Api.getRecipeQueue(projectId),
							false,
						);

						if (!newResponse?.projectHasRunningRecipe) {
							clearInterval(intervalId);
							resolve();
						}
					} catch (e) {
						clearInterval(intervalId);
						reject(e);
					}
				}, RECIPE_QUEUE_POLL_MS);
			});

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] }),
				queryClient.invalidateQueries({ queryKey: [QUERY_KEY_MACHINE_REMAINING_CAPACITY] }),
			]);
		},
	});
};

export default useAutoSchedule;
