import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { FASTAPI_BASE_URL } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';

// ────────────────────────────────────────────────────────────────────────────
// Vacation mode (F2)
// ────────────────────────────────────────────────────────────────────────────
//
// A planner declares a vacation date range; while today falls inside it the
// OTHER planner covers ALL machines (both factories) and the vacationing planner
// becomes read-only. The record is shared server-side (see backend
// services/vacation_store.py) so both browsers see the same state.

export type VacationPerson = 'kari' | 'mark';

export interface VacationRecord {
	person: VacationPerson;
	start_date: string; // inclusive, YYYY-MM-DD
	end_date: string; // inclusive, YYYY-MM-DD
}

/** Who currently covers everything because the other planner is away. */
export interface VacationCoverage {
	onVacation: VacationPerson;
	covering: VacationPerson;
}

export const QUERY_KEY_VACATION = 'vacation';

/** Local date as YYYY-MM-DD, so string comparison against the stored range works. */
export const todayISO = (): string => {
	const d = new Date();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${d.getFullYear()}-${m}-${day}`;
};

const isActive = (r: VacationRecord, todayStr: string): boolean =>
	Boolean(r.start_date) && Boolean(r.end_date) && todayStr >= r.start_date && todayStr <= r.end_date;

/**
 * Derive the active coverage from the records. Coverage applies only when
 * exactly one planner is on vacation today — if both (or neither) are away,
 * fall back to normal ownership (null).
 */
export const computeCoverage = (records: VacationRecord[], todayStr: string): VacationCoverage | null => {
	const away = new Set(records.filter((r) => isActive(r, todayStr)).map((r) => r.person));
	if (away.has('kari') && !away.has('mark')) return { onVacation: 'kari', covering: 'mark' };
	if (away.has('mark') && !away.has('kari')) return { onVacation: 'mark', covering: 'kari' };
	return null;
};

const authHeaders = () => {
	const token = getToken();
	return token ? { Authorization: `Bearer ${token}` } : {};
};

export interface UseVacationResult {
	records: VacationRecord[];
	coverage: VacationCoverage | null;
	isLoading: boolean;
	setVacation: ReturnType<typeof useMutation<unknown, unknown, VacationRecord>>;
	clearVacation: ReturnType<typeof useMutation<unknown, unknown, VacationPerson>>;
}

const useVacation = (): UseVacationResult => {
	const queryClient = useQueryClient();

	const query = useQuery({
		queryKey: [QUERY_KEY_VACATION],
		queryFn: async (): Promise<VacationRecord[]> => {
			const { data } = await axios.get(`${FASTAPI_BASE_URL}/api/v1/vacation`, {
				headers: { ...authHeaders() },
			});
			const list = Array.isArray(data?.vacations) ? data.vacations : [];
			return list as VacationRecord[];
		},
		refetchInterval: 5 * 60 * 1000,
		refetchOnReconnect: true,
		refetchOnMount: 'always',
		staleTime: 0,
	});

	const records = useMemo(() => query.data ?? [], [query.data]);

	// Stable reference unless the records actually change, so consumers'
	// permission callbacks (which depend on coverage) don't churn every render.
	const coverage = useMemo(
		() => computeCoverage(records, todayISO()),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[JSON.stringify(records)],
	);

	const setVacation = useMutation<unknown, unknown, VacationRecord>({
		mutationFn: async (input: VacationRecord) => {
			const { data } = await axios.post(`${FASTAPI_BASE_URL}/api/v1/vacation`, input, {
				headers: { 'Content-Type': 'application/json', ...authHeaders() },
			});
			return data;
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY_VACATION] }),
	});

	const clearVacation = useMutation<unknown, unknown, VacationPerson>({
		mutationFn: async (person: VacationPerson) => {
			const { data } = await axios.delete(`${FASTAPI_BASE_URL}/api/v1/vacation`, {
				data: { person },
				headers: { 'Content-Type': 'application/json', ...authHeaders() },
			});
			return data;
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY_VACATION] }),
	});

	return { records, coverage, isLoading: query.isPending, setVacation, clearVacation };
};

export default useVacation;
