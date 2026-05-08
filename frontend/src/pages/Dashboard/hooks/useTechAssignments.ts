import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'cabot.chm.dashboard.techAssignments.v1';

export interface TechAssignment {
	technician: string;
	notes: string;
	updatedAt: string;
}

type AssignmentMap = Record<string, TechAssignment>;

function readAll(): AssignmentMap {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return {};
		const parsed = JSON.parse(raw);
		if (parsed && typeof parsed === 'object') return parsed as AssignmentMap;
	} catch {
		// fall through
	}
	return {};
}

function writeAll(map: AssignmentMap) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
	} catch {
		// ignore quota / access errors
	}
}

/**
 * Per-changeover technician assignment, persisted to localStorage so the planner
 * can scribble on the schedule while we don't yet have a backend for this.
 */
export function useTechAssignments() {
	const [map, setMap] = useState<AssignmentMap>(() => readAll());

	useEffect(() => {
		writeAll(map);
	}, [map]);

	const get = useCallback((id: string): TechAssignment | undefined => map[id], [map]);

	const set = useCallback((id: string, partial: Partial<TechAssignment>) => {
		setMap((prev) => {
			const existing = prev[id] ?? { technician: '', notes: '', updatedAt: '' };
			return {
				...prev,
				[id]: {
					...existing,
					...partial,
					updatedAt: new Date().toISOString(),
				},
			};
		});
	}, []);

	const clear = useCallback((id: string) => {
		setMap((prev) => {
			if (!(id in prev)) return prev;
			const next = { ...prev };
			delete next[id];
			return next;
		});
	}, []);

	const allTechnicians = useCallback(() => {
		const names = new Set<string>();
		for (const v of Object.values(map)) {
			if (v.technician) names.add(v.technician);
		}
		return Array.from(names).sort();
	}, [map]);

	return { get, set, clear, allTechnicians, count: Object.keys(map).length };
}
