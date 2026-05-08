import { useQuery } from '@tanstack/react-query';
import api from '../client';
import { EntityDataDto } from '@rapidcanvas/rc-api-core';
import { SCHEDULE_DATASETS, DEFAULT_SCENARIO_ID } from '../utils/constants';

interface ScheduleParams {
	scenarioId?: string;
	// projectRunEntryId?: string; // TODO: Implementar quando o projeto tiver projectRunEntryId
}

const useSchedule = (params: ScheduleParams) => {
	return useQuery({
		queryKey: ['schedule', params],
		queryFn: async (): Promise<EntityDataDto> => {
			const response = await api.EntityControllerApi.getEntityData(SCHEDULE_DATASETS.SCHEDULE.entityId, {
				scenarioId: params.scenarioId || DEFAULT_SCENARIO_ID,
				// projectRunEntryId: params.projectRunEntryId, // TODO: Implementar quando o projeto tiver projectRunEntryId
				runEntityName: 'main',
				rowsStart: 0,
				rowsEnd: 9999999,
				columnLimit: 200,
				enablePagination: true,
			});
			return response.data;
		},
		staleTime: 5 * 60 * 1000, // 5 minutos
	});
};

export default useSchedule;
export type { ScheduleParams };
