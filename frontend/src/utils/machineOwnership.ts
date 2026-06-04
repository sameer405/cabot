// ────────────────────────────────────────────────────────────────────────────
// Machine ownership registry (primary_user)
// ────────────────────────────────────────────────────────────────────────────
//
// The customer now ships a real `primary_user` column in df_machine.csv (values
// "kari" / "mark"), replacing the old "Kari = NFLD A–C, Mark = D–Z" prefix
// guess. Ownership no longer follows the machine-id letter — within a single set
// (e.g. NFLD A1) the two planners' machines are interleaved.
//
// useMachineList parses primary_user as it reads each site's roster and calls
// registerMachineOwners() here. usePlannerIdentity then reads this registry
// instead of the old regex, so edit permission / "My Machines" / Finalize all
// follow the real assignment. This is a module-level map (no Context) to match
// the existing module-scoped identity pattern — there is one roster per tab.

import { ScheduleSite } from './scheduleLocation';

// machine_id → owner ("kari" | "mark" | other), per site. Lower-cased on write.
const _ownerBySite: Record<ScheduleSite, Map<string, string>> = {
	[ScheduleSite.Northfield]: new Map(),
	[ScheduleSite.Waterbury]: new Map(),
};

/** Replace the owner map for a site from a freshly parsed roster. */
export function registerMachineOwners(
	site: ScheduleSite,
	entries: ReadonlyArray<{ id: string; owner?: string }>,
): void {
	const map = new Map<string, string>();
	for (const { id, owner } of entries) {
		const key = String(id ?? '').trim();
		const val = String(owner ?? '').trim().toLowerCase();
		if (key && val) map.set(key, val);
	}
	_ownerBySite[site] = map;
}

/** Owner of a machine in a site, or undefined if unknown / not yet loaded. */
export function getMachineOwner(site: ScheduleSite, machineId: string): string | undefined {
	return _ownerBySite[site].get(String(machineId ?? '').trim());
}

/** Does this identity own at least one machine in this site? */
export function siteHasMachinesFor(site: ScheduleSite, identity: string): boolean {
	const target = String(identity ?? '').trim().toLowerCase();
	if (!target) return false;
	for (const owner of _ownerBySite[site].values()) {
		if (owner === target) return true;
	}
	return false;
}
