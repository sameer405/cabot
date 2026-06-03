import { useQuery, UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import Papa from 'papaparse';

import api from '../client';
import axios from 'axios';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { ScheduleSite } from '../utils/scheduleLocation';
import { registerMachineOwners } from '../utils/machineOwnership';
import { Machine } from '../pages/CHMScheduleApp/types';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

export const QUERY_KEY_MACHINE_LIST = 'machineList';

/**
 * Loads the FULL machine roster for the current site from `df_machine.csv`.
 *
 * The schedule grid otherwise derives its machine rows purely from the unique
 * `machine_id` values present in df_schedule_final / df_schedule_intermediate.
 * That means a machine whose MOs have all finished — and which the 5-minute sync
 * therefore dropped from those CSVs — disappears from the UI entirely, so a
 * planner can no longer see it or drop new MOs onto it (Kari's complaint).
 *
 * This hook reads df_machine.csv (which lists every machine for the factory,
 * MO or not) so the page can union the roster in and render empty machines as
 * droppable rows. Pure display layer — it never writes any core schedule CSV.
 *
 * df_machine.csv columns: rec_id, machine_id, location, configuration,
 * start_date, end_date, create_date, update_date, set_id, primary_user.
 *
 * `primary_user` (the planner who owns each machine) is parsed onto Machine.owner
 * and registered in the machine-ownership registry so edit permission / "My
 * Machines" / Finalize follow the real assignment rather than a id-prefix guess.
 */
const useMachineList = (): UseQueryResult<Machine[], unknown> => {
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);

	// Resolves to e.g. `current_schedule_northfield/df_machine.csv`.
	const machinePath = applyLocationToScheduleDataPath('current_schedule/df_machine.csv', scheduleLocation);

	return useQuery({
		queryKey: [QUERY_KEY_MACHINE_LIST, scheduleLocation],
		enabled: Boolean(machinePath),
		queryFn: async () => {
			const { data } = await api.ArtifactsControllerApi.getDownloadSignedUrl1(machinePath!);

			if (!data?.signedUrl) {
				throw new Error('No signed URL returned for df_machine.csv');
			}

			const response = await axios.get(data.signedUrl, {
				responseType: 'text',
				headers: { ...data.headers, 'Access-Control-Allow-Origin': '*' },
			});

			if (!response?.data) {
				throw new Error('No df_machine.csv data received');
			}

			const parsed = Papa.parse<CSVRow>(response.data, {
				header: true,
				skipEmptyLines: true,
				transformHeader: (header) => header.trim(),
			});

			const today = new Date();
			today.setHours(0, 0, 0, 0);

			const fallbackFacility = scheduleLocation === ScheduleSite.Waterbury ? 'WTBY' : 'NFLD';
			const machines: Machine[] = [];
			const seen = new Set<string>();

			for (const row of parsed.data) {
				const id = String(row.machine_id ?? '').trim();
				if (!id || seen.has(id)) continue;

				// Skip retired machines: end_date set and already in the past.
				// Empty / "None" / "nan" end_date means the machine is still active.
				const endRaw = String(row.end_date ?? '').trim().toLowerCase();
				if (endRaw && endRaw !== 'none' && endRaw !== 'nan') {
					const end = new Date(endRaw);
					if (!Number.isNaN(end.getTime()) && end < today) continue;
				}

				seen.add(id);

				// df_machine.configuration is an integer (e.g. 7). The schedule CSV
				// encodes machine config as "M07". Format to match so empty machines
				// read consistently next to scheduled ones.
				const cfgRaw = String(row.configuration ?? '').trim();
				const config = cfgRaw && /^\d+$/.test(cfgRaw) ? `M${cfgRaw.padStart(2, '0')}` : cfgRaw;

				machines.push({
					id,
					name: `Machine ${id}`,
					facility: String(row.location ?? '').trim() || fallbackFacility,
					set: String(row.set_id ?? '').trim(),
					owner: String(row.primary_user ?? '').trim().toLowerCase() || undefined,
					config,
					status: 'running',
					locked: false,
				});
			}

			// Surface the primary_user ownership to the permission layer (edit
			// rights / My Machines / Finalize all read this registry).
			if (scheduleLocation) {
				registerMachineOwners(scheduleLocation, machines.map((m) => ({ id: m.id, owner: m.owner })));
			}

			return machines;
		},
		staleTime: 5 * 60 * 1000,
		refetchOnReconnect: true,
		refetchOnMount: 'always',
	});
};

export default useMachineList;
