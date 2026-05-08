import { UseQueryResult, useQuery } from '@tanstack/react-query';

import api from '../client';
import { getSlug } from '../utils/helpers';
import { DataappAskAIConfig } from '@rapidcanvas/rc-api-core';

const QUERY_KEY_DATAAPP_BY_SLUG = 'query-key-dataapp-by-slug';

export type ProjectIdMappingKey = 'waterburyNormal' | 'waterburyPrimary' | 'northfieldNormal' | 'northfieldPrimary';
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
			const slug = getSlug();

			// Local dev bypass: skip the slug fetch and return a stub so the app can render.
			if (import.meta.env.DEV && !localStorage.getItem('token')) {
				return {
					projectId: '',
					scenarioId: '',
					runProjectName: '',
					predictionServiceName: '',
					newAskAIFlow: false,
					dataAppId: '',
					askAIConfig: {} as DataappAskAIConfig,
					entityName: '',
					projectIdMapping: {
						waterburyNormal: '',
						waterburyPrimary: '',
						northfieldNormal: '',
						northfieldPrimary: '',
					},
				} as IDataAppDetails;
			}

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
					waterburyNormal: data.metadata?.waterbury_normal!,
					waterburyPrimary: data.metadata?.waterbury_primary!,
					northfieldNormal: data.metadata?.northfield_normal!,
					northfieldPrimary: data.metadata?.northfield_primary!,
				},
			};
		},
	});
};

export { QUERY_KEY_DATAAPP_BY_SLUG };
export default useDataAppBySlug;
