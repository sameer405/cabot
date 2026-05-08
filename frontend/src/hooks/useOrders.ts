import { useQuery } from '@tanstack/react-query';
import api from '../client';
import { EntityDataDto } from '@rapidcanvas/rc-api-core';
import { OVERVIEW_DATASETS, DEFAULT_SCENARIO_ID } from '../utils/constants';

interface OrdersParams {
	scenarioId?: string;
	// projectRunEntryId?: string; // TODO: Implementar quando o projeto tiver projectRunEntryId
}

const useOrders = (params: OrdersParams) => {
	return useQuery({
		queryKey: ['orders', params],
		queryFn: async (): Promise<EntityDataDto> => {
			const response = await api.EntityControllerApi.getEntityData(OVERVIEW_DATASETS.ORDERS.entityId, {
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

export default useOrders;
export type { OrdersParams };
