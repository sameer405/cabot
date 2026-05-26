import { UseQueryResult, useQuery } from '@tanstack/react-query';

import api from '../client';
import { getSlug } from '../utils/helpers';
import { DataappAskAIConfig } from '@rapidcanvas/rc-api-core';

const QUERY_KEY_DATAAPP_BY_SLUG = 'query-key-dataapp-by-slug';

export type ProjectIdMappingKey =
	| 'northfieldStep1' | 'northfieldStep2' | 'northfieldStep3' | 'northfieldStep4'
	| 'waterburyStep1'  | 'waterburyStep2'  | 'waterburyStep3'  | 'waterburyStep4';
export type ProjectIdMapping = Record<ProjectIdMappingKey, string>;

export interface IDataAppDetails {
	projectId: string;
	scenarioId: string;
	projectIdMapping: ProjectIdMapping;

	runProjectName: string;
	predictionServiceName: string;
	newAskAIFlow: boolean;
	dataAppId: string;
	askAIConfig: DataappAskAIConfig;
	entityName: string;
	path?: string;
	unscheduledMosPath?: string;
	modifyPath?: string;
	editPath?: string;
	downtimePath?: string;
	remainingCapacityPath?: string;
	ps?: string;
}

export const useDataAppBySlug = (): UseQueryResult<IDataAppDetails, unknown> => {
	return useQuery({
		staleTime: Infinity,
		queryKey: [QUERY_KEY_DATAAPP_BY_SLUG],
		queryFn: async () => {
			// Local dev bypass: skip the platform DataApp lookup and return a
			// minimal synthetic record. Hooks downstream use defaults like
			// `current_schedule/df_schedule_edited.csv` when paths are absent.
			if (import.meta.env.DEV) {
				return {
					projectId: 'local-dev-project',
					scenarioId: 'local-dev-scenario',
					runProjectName: '',
					predictionServiceName: '',
					newAskAIFlow: false,
					dataAppId: 'local-dev-dataapp',
					askAIConfig: {},
					entityName: '',
					projectIdMapping: {
						northfieldStep1: '',
						northfieldStep2: '',
						northfieldStep3: '',
						northfieldStep4: '',
						waterburyStep1: '',
						waterburyStep2: '',
						waterburyStep3: '',
						waterburyStep4: '',
					},
				} as IDataAppDetails;
			}

			const slug = getSlug();

			if (!slug) {
				throw 'slug is absent';
			}

			const { data } = await api.DataAppControllerApi.getDataAppsBySlug(slug);

			return {
				projectId: data.projectId || '',
				scenarioId: data.scenarioId || '',
				runProjectName: data.metadata?.runProjectName || '',
				predictionServiceName: data.metadata?.predictionServiceName || '',
				newAskAIFlow: data?.newAskAIFlow || false,
				dataAppId: data.id || '',
				askAIConfig: data.askAIConfig || {},
				entityName: data.params?.entity_name || '',
				path: data.metadata?.path,
				unscheduledMosPath: data.metadata?.unscheduled_path,
				modifyPath: data.metadata?.modify_path,
				editPath: data.metadata?.edit_path,
				downtimePath: data.metadata?.downtime_path,
				remainingCapacityPath: data.metadata?.capacity_path,
				ps: data.metadata?.ps,
				projectIdMapping: {
					northfieldStep1: data.metadata?.northfield_step1!,
					northfieldStep2: data.metadata?.northfield_step2!,
					northfieldStep3: data.metadata?.northfield_step3!,
					northfieldStep4: data.metadata?.northfield_step4!,
					waterburyStep1:  data.metadata?.waterbury_step1!,
					waterburyStep2:  data.metadata?.waterbury_step2!,
					waterburyStep3:  data.metadata?.waterbury_step3!,
					waterburyStep4:  data.metadata?.waterbury_step4!,
				},
			};
		},
	});
};

export { QUERY_KEY_DATAAPP_BY_SLUG };
export default useDataAppBySlug;
