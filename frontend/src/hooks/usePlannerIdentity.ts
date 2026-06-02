import { useCallback, useEffect, useState } from 'react';

import {
	NFLD_PLANNER_PREFIX,
	PLANNER_IDENTITY_STORAGE_KEY,
	PlannerIdentity,
	WTBY_EDITABLE_BY,
} from '../utils/constants';
import { ScheduleSite } from '../utils/scheduleLocation';
import useVacation, { VacationCoverage } from './useVacation';

// ─── Module-level state ─────────────────────────────────────────────────────
//
// We keep identity + modal-open state at module scope (not React state) so
// every component that calls usePlannerIdentity() sees the same value without
// needing a Context provider. A tiny pub/sub list pushes re-renders.
//
// This is intentionally simple — there is one identity per browser tab, never
// more.

function isPlannerIdentity(v: string | null): v is PlannerIdentity {
	return v === 'kari' || v === 'mark' || v === 'other';
}

function readPersisted(): PlannerIdentity | null {
	try {
		const raw = localStorage.getItem(PLANNER_IDENTITY_STORAGE_KEY);
		if (raw && isPlannerIdentity(raw)) return raw;
	} catch {
		// localStorage unavailable (e.g. private mode)
	}
	return null;
}

let _identity: PlannerIdentity | null = readPersisted();
let _modalOpen = _identity === null; // force-open on first launch

const listeners = new Set<() => void>();
function notify(): void {
	listeners.forEach((cb) => cb());
}

// ─── Hook ───────────────────────────────────────────────────────────────────

export interface UsePlannerIdentityResult {
	identity: PlannerIdentity | null;
	setIdentity: (id: PlannerIdentity) => void;
	isModalOpen: boolean;
	openModal: () => void;
	closeModal: () => void;
	/** Can the current identity edit this machine in this site? */
	canEditMachine: (machineId: string, site: ScheduleSite) => boolean;
	/** Should the Edit-Mode button be enabled for the current identity in this site? */
	canEnterEditMode: (site: ScheduleSite) => boolean;
	/** Of the given machine ids, which ones is the current identity allowed to edit? */
	getMyMachineIdList: (site: ScheduleSite, allMachineIds: string[]) => string[];
	/** Active vacation coverage, or null. Drives the read-only / cover-all override. */
	vacationCoverage: VacationCoverage | null;
}

export const usePlannerIdentity = (): UsePlannerIdentityResult => {
	// Local copies of the module-level shared state. The effect below keeps them
	// in sync via the listener list, so derived callbacks (with [identity] deps)
	// stay stable and consumers can safely place them in useEffect deps.
	const [identity, setIdentityLocal] = useState<PlannerIdentity | null>(() => _identity);
	const [isModalOpen, setModalOpenLocal] = useState<boolean>(() => _modalOpen);

	// Vacation coverage (F2): while one planner is away, the other covers ALL
	// machines (both sites) and the vacationing one is read-only everywhere.
	const { coverage } = useVacation();

	useEffect(() => {
		const onChange = () => {
			setIdentityLocal(_identity);
			setModalOpenLocal(_modalOpen);
		};
		listeners.add(onChange);
		return () => {
			listeners.delete(onChange);
		};
	}, []);

	const setIdentity = useCallback((id: PlannerIdentity) => {
		try {
			localStorage.setItem(PLANNER_IDENTITY_STORAGE_KEY, id);
		} catch {
			// ignore quota / access errors
		}
		_identity = id;
		_modalOpen = false;
		notify();
	}, []);

	const openModal = useCallback(() => {
		_modalOpen = true;
		notify();
	}, []);

	const closeModal = useCallback(() => {
		// First-time selection cannot be cancelled — only allow close once an identity is set.
		if (_identity !== null) {
			_modalOpen = false;
			notify();
		}
	}, []);

	const canEditMachine = useCallback(
		(machineId: string, site: ScheduleSite): boolean => {
			if (!identity || identity === 'other') return false;
			// Vacation override: the vacationing planner is read-only everywhere; the
			// covering planner can edit ALL machines on BOTH sites.
			if (coverage) {
				if (identity === coverage.onVacation) return false;
				if (identity === coverage.covering) return true;
			}
			if (site === ScheduleSite.Waterbury) {
				return WTBY_EDITABLE_BY.includes(identity);
			}
			if (site === ScheduleSite.Northfield) {
				if (identity === 'kari') return NFLD_PLANNER_PREFIX.kari.test(machineId);
				if (identity === 'mark') return NFLD_PLANNER_PREFIX.mark.test(machineId);
			}
			return false;
		},
		[identity, coverage],
	);

	const canEnterEditMode = useCallback(
		(site: ScheduleSite): boolean => {
			if (!identity || identity === 'other') return false;
			// Vacation override (see canEditMachine).
			if (coverage) {
				if (identity === coverage.onVacation) return false;
				if (identity === coverage.covering) return true;
			}
			if (site === ScheduleSite.Waterbury) return WTBY_EDITABLE_BY.includes(identity);
			if (site === ScheduleSite.Northfield) return identity === 'kari' || identity === 'mark';
			return false;
		},
		[identity, coverage],
	);

	const getMyMachineIdList = useCallback(
		(site: ScheduleSite, allMachineIds: string[]): string[] => {
			if (!identity || identity === 'other') return [];
			return allMachineIds.filter((id) => canEditMachine(id, site));
		},
		[identity, canEditMachine],
	);

	return {
		identity,
		setIdentity,
		isModalOpen,
		openModal,
		closeModal,
		canEditMachine,
		canEnterEditMode,
		getMyMachineIdList,
		vacationCoverage: coverage,
	};
};

export default usePlannerIdentity;
