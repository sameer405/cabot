import { useQuery } from '@tanstack/react-query';
import axios from 'axios';

import { FASTAPI_BASE_URL } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';

export interface MachineSet {
	set_id: string;
	machine_count: number;
}

type Site = 'nfld' | 'wtby';

// Fetches the machine sets for a site so the auto-schedule set picker can list
// them. Disabled until `enabled` (i.e. the picker is open) to avoid eager calls.
// `person` (kari/mark) scopes the listing to that planner's machines: only sets
// they own show up, and each machine_count counts ONLY their machines in the set
// — so picking a shared set reschedules just their machines.
const useMachineSets = (site: Site, enabled: boolean, person?: string) =>
	useQuery({
		queryKey: ['machineSets', site, person ?? ''],
		enabled,
		staleTime: 5 * 60 * 1000,
		queryFn: async (): Promise<MachineSet[]> => {
			const token = getToken();
			const { data } = await axios.get(`${FASTAPI_BASE_URL}/api/v1/autoschedule/${site}/sets`, {
				params: person ? { person } : undefined,
				headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
			});
			return (data?.sets as MachineSet[]) ?? [];
		},
	});

export default useMachineSets;
