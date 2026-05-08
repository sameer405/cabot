import { useQuery } from '@tanstack/react-query';
import api from '../client';
import { EntityDataDto } from '@rapidcanvas/rc-api-core';
import { SCHEDULE_DATASETS, DEFAULT_SCENARIO_ID } from '../utils/constants';

interface MachineParams {
	scenarioId?: string;
}

const useMachine = (params: MachineParams) => {
	return useQuery({
		queryKey: ['machine', params],
		queryFn: async (): Promise<EntityDataDto> => {
			const response = await api.EntityControllerApi.getEntityData(SCHEDULE_DATASETS.MACHINE.entityId, {
				scenarioId: params.scenarioId || DEFAULT_SCENARIO_ID,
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

export default useMachine;
