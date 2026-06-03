/**
 * Layer 3 — Atomic MO Claims (frontend hook).
 *
 * Talks to the backend's /api/v1/claims/* endpoints. Phase A is in-memory on the
 * backend; this hook doesn't care — same contract in Phase B (SQL).
 *
 * Behind a feature flag (`VITE_CLAIMS_ENABLED=true`) so we can ship without
 * turning it on in prod until ready.
 *
 * See 2026-05-28-cabot-atomic-claims-layer3-design.md §7.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { FASTAPI_BASE_URL } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';
import usePlannerIdentity from './usePlannerIdentity';
import { ScheduleSite } from '../utils/scheduleLocation';

// Helper: every claim request must carry the RC platform bearer token, otherwise
// the /fastapiapps/* proxy returns 401 before the request even reaches the FastAPI.
// The token lives in localStorage (set by withToken HOC on app load).
const authHeaders = (): Record<string, string> => {
	const token = getToken();
	return token ? { Authorization: `Bearer ${token}` } : {};
};

export const CLAIMS_ENABLED =
	(import.meta.env.VITE_CLAIMS_ENABLED as string | undefined) === 'true';

export const QUERY_KEY_CLAIMS_ACTIVE = 'claims-active';

export type ClaimFacility = 'NFLD' | 'WTBY';

export interface ActiveClaim {
	mo_id: string;
	claimed_by: 'kari' | 'mark';
	machine_id: string;
	facility: ClaimFacility;
	claimed_at: string;
	expires_at: string;
}

export interface ClaimConflict {
	mo_id: string;
	claimed_by: 'kari' | 'mark';
	machine_id: string;
	claimed_at: string;
	expires_at: string;
	message: string;
}

export type AcquireResult =
	| { ok: true; status: 'acquired' | 'refreshed'; mo_id: string; machine_id: string; expires_at: string }
	| { ok: false; conflict: ClaimConflict };

function facilityFromSite(site: ScheduleSite | undefined): ClaimFacility {
	return site === ScheduleSite.Waterbury ? 'WTBY' : 'NFLD';
}

const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000; // half of the backend's 30 min TTL
const POLL_INTERVAL_MS = 60 * 1000;

interface UseClaimsOptions {
	site: ScheduleSite | undefined;
}

export default function useClaims({ site }: UseClaimsOptions) {
	const { identity } = usePlannerIdentity();
	const queryClient = useQueryClient();
	const facility = facilityFromSite(site);
	const plannerId = identity === 'kari' || identity === 'mark' ? identity : null;

	// Track whether the claim service is reachable — flips false on repeated failure,
	// true on the next success. Surfaced to the UI as a small status indicator.
	const [isOnline, setIsOnline] = useState(true);
	const consecutiveFailuresRef = useRef(0);

	const recordSuccess = useCallback(() => {
		consecutiveFailuresRef.current = 0;
		setIsOnline(true);
	}, []);

	const recordFailure = useCallback((error: unknown) => {
		consecutiveFailuresRef.current += 1;
		if (consecutiveFailuresRef.current >= 2) {
			setIsOnline(false);
		}
		// Surface for debugging without spamming the user.
		// eslint-disable-next-line no-console
		console.warn('[claims] request failed', error);
	}, []);

	// ───── GET /claims/active — background poll ─────

	const activeClaimsQuery = useQuery({
		queryKey: [QUERY_KEY_CLAIMS_ACTIVE, facility],
		queryFn: async () => {
			try {
				const { data } = await axios.get<{ claims: ActiveClaim[] }>(
					`${FASTAPI_BASE_URL}/api/v1/claims/active`,
					{ params: { facility }, headers: authHeaders() },
				);
				recordSuccess();
				return data.claims;
			} catch (err) {
				recordFailure(err);
				throw err;
			}
		},
		enabled: CLAIMS_ENABLED,
		// Poll regardless of whether the tab is in the foreground — without this, React
		// Query pauses refetchInterval for background tabs, which would block Mark's
		// app from learning about Kari's claim until he refocuses his tab.
		refetchInterval: POLL_INTERVAL_MS,
		refetchIntervalInBackground: true,
		refetchOnWindowFocus: true,
		// Treat any cached result older than zero as stale so window-focus and manual
		// invalidates ALWAYS refetch. Without this they can no-op for the first 30s.
		staleTime: 0,
		retry: false,
	});

	const activeClaims = useMemo<Map<string, ActiveClaim>>(() => {
		const map = new Map<string, ActiveClaim>();
		for (const c of activeClaimsQuery.data ?? []) {
			map.set(c.mo_id, c);
		}
		return map;
	}, [activeClaimsQuery.data]);

	const refreshActiveClaims = useCallback(() => {
		if (!CLAIMS_ENABLED) return Promise.resolve();
		return queryClient.invalidateQueries({ queryKey: [QUERY_KEY_CLAIMS_ACTIVE, facility] });
	}, [queryClient, facility]);

	// ───── Local "pending claim" set — drives the amber outline on the MO block ─────

	const [pendingClaims, setPendingClaims] = useState<Set<string>>(() => new Set());

	const addPending = useCallback((moId: string) => {
		setPendingClaims((prev) => {
			if (prev.has(moId)) return prev;
			const next = new Set(prev);
			next.add(moId);
			return next;
		});
	}, []);

	const removePending = useCallback((moId: string) => {
		setPendingClaims((prev) => {
			if (!prev.has(moId)) return prev;
			const next = new Set(prev);
			next.delete(moId);
			return next;
		});
	}, []);

	// ───── Single acquire / release ─────

	const acquireClaim = useCallback(
		async (moId: string, machineId: string): Promise<AcquireResult> => {
			if (!CLAIMS_ENABLED || !plannerId) {
				// No-op when disabled or for read-only roles. Treat as "acquired" so the
				// caller's optimistic UI doesn't roll back.
				return { ok: true, status: 'acquired', mo_id: moId, machine_id: machineId, expires_at: '' };
			}
			addPending(moId);
			try {
				const { data } = await axios.post(
					`${FASTAPI_BASE_URL}/api/v1/claims/acquire`,
					{ mo_id: moId, machine_id: machineId, facility, planner_id: plannerId },
					{ headers: authHeaders() },
				);
				recordSuccess();
				// Add this claim into the local cache immediately so we don't need to
				// wait for the next poll to filter the queue.
				queryClient.setQueryData<ActiveClaim[] | undefined>(
					[QUERY_KEY_CLAIMS_ACTIVE, facility],
					(prev) => {
						const next = (prev ?? []).filter((c) => c.mo_id !== moId);
						next.push({
							mo_id: moId,
							claimed_by: plannerId,
							machine_id: machineId,
							facility,
							claimed_at: new Date().toISOString(),
							expires_at: data.expires_at,
						});
						return next;
					},
				);
				return {
					ok: true,
					status: data.status,
					mo_id: moId,
					machine_id: data.machine_id,
					expires_at: data.expires_at,
				};
			} catch (err) {
				if (axios.isAxiosError(err) && err.response?.status === 409) {
					recordSuccess(); // backend reached, just refused — service is healthy
					const conflict = err.response.data?.detail as ClaimConflict;
					return { ok: false, conflict: { ...conflict, mo_id: moId } };
				}
				recordFailure(err);
				// Backend unreachable — degrade gracefully: treat as acquired so the
				// drop completes locally. Finalize-time conflict detection is the safety net.
				return { ok: true, status: 'acquired', mo_id: moId, machine_id: machineId, expires_at: '' };
			} finally {
				removePending(moId);
			}
		},
		[CLAIMS_ENABLED, plannerId, facility, addPending, removePending, queryClient, recordSuccess, recordFailure],
	);

	const releaseClaim = useCallback(
		async (moId: string): Promise<void> => {
			if (!CLAIMS_ENABLED || !plannerId) return;
			try {
				await axios.delete(`${FASTAPI_BASE_URL}/api/v1/claims/${encodeURIComponent(moId)}`, {
					params: { planner_id: plannerId },
					headers: authHeaders(),
				});
				recordSuccess();
				queryClient.setQueryData<ActiveClaim[] | undefined>(
					[QUERY_KEY_CLAIMS_ACTIVE, facility],
					(prev) => (prev ?? []).filter((c) => c.mo_id !== moId),
				);
			} catch (err) {
				if (axios.isAxiosError(err) && (err.response?.status === 404 || err.response?.status === 403)) {
					recordSuccess(); // expected on stale/orphan releases
					return;
				}
				recordFailure(err);
			}
		},
		[CLAIMS_ENABLED, plannerId, facility, queryClient, recordSuccess, recordFailure],
	);

	const batchAcquire = useCallback(
		async (items: { mo_id: string; machine_id: string }[]) => {
			if (!CLAIMS_ENABLED || !plannerId || items.length === 0) {
				return { acquired: items.map((i) => ({ ...i, expires_at: '' })), conflicts: [] };
			}
			try {
				const { data } = await axios.post(
					`${FASTAPI_BASE_URL}/api/v1/claims/batch-acquire`,
					{ planner_id: plannerId, facility, items },
					{ headers: authHeaders() },
				);
				recordSuccess();
				refreshActiveClaims();
				return data as { acquired: { mo_id: string; machine_id: string; expires_at: string }[]; conflicts: ClaimConflict[] };
			} catch (err) {
				recordFailure(err);
				// Degrade: claim system unreachable; allow the optimistic placement.
				return { acquired: items.map((i) => ({ ...i, expires_at: '' })), conflicts: [] };
			}
		},
		[CLAIMS_ENABLED, plannerId, facility, refreshActiveClaims, recordSuccess, recordFailure],
	);

	const batchRelease = useCallback(
		async (moIds: string[]) => {
			if (!CLAIMS_ENABLED || !plannerId || moIds.length === 0) return;
			try {
				await axios.post(
					`${FASTAPI_BASE_URL}/api/v1/claims/batch-release`,
					{ planner_id: plannerId, mo_ids: moIds },
					{ headers: authHeaders() },
				);
				recordSuccess();
				refreshActiveClaims();
			} catch (err) {
				recordFailure(err);
			}
		},
		[CLAIMS_ENABLED, plannerId, refreshActiveClaims, recordSuccess, recordFailure],
	);

	const releaseAll = useCallback(async () => {
		if (!CLAIMS_ENABLED || !plannerId) return;
		try {
			await axios.post(
				`${FASTAPI_BASE_URL}/api/v1/claims/release-all`,
				{ planner_id: plannerId, facility },
				{ headers: authHeaders() },
			);
			recordSuccess();
			refreshActiveClaims();
		} catch (err) {
			recordFailure(err);
		}
	}, [CLAIMS_ENABLED, plannerId, facility, refreshActiveClaims, recordSuccess, recordFailure]);

	// ───── Best-effort release-on-unload ─────
	// If the planner closes the tab or navigates away, drop their outstanding claims
	// so the other planner doesn't have to wait for the 30-min TTL.

	useEffect(() => {
		if (!CLAIMS_ENABLED || !plannerId) return;
		const handler = () => {
			const claimsAtUnload = activeClaimsQuery.data ?? [];
			const mine = claimsAtUnload.filter((c) => c.claimed_by === plannerId).map((c) => c.mo_id);
			if (mine.length === 0) return;
			// fetch with keepalive survives the page unload AND supports headers (unlike
			// sendBeacon, which can't add the RC platform's required Authorization token).
			try {
				fetch(`${FASTAPI_BASE_URL}/api/v1/claims/batch-release`, {
					method: 'POST',
					keepalive: true,
					headers: { 'Content-Type': 'application/json', ...authHeaders() },
					body: JSON.stringify({ planner_id: plannerId, mo_ids: mine }),
				}).catch(() => {
					/* TTL still bounds the lifetime if this fails */
				});
			} catch {
				/* swallow */
			}
		};
		window.addEventListener('pagehide', handler);
		return () => window.removeEventListener('pagehide', handler);
	}, [CLAIMS_ENABLED, plannerId, activeClaimsQuery.data]);

	// ───── Heartbeat loop ─────
	// Periodically refresh TTL for every MO this planner is currently holding.

	useEffect(() => {
		if (!CLAIMS_ENABLED || !plannerId) return;
		const tick = async () => {
			const mine = (activeClaimsQuery.data ?? []).filter((c) => c.claimed_by === plannerId);
			for (const claim of mine) {
				try {
					await axios.put(
						`${FASTAPI_BASE_URL}/api/v1/claims/${encodeURIComponent(claim.mo_id)}/heartbeat`,
						null,
						{ params: { planner_id: plannerId }, headers: authHeaders() },
					);
				} catch (err) {
					// 404 means the claim expired between polls — surface so the UI can recover.
					if (axios.isAxiosError(err) && err.response?.status === 404) {
						refreshActiveClaims();
					}
				}
			}
		};
		const id = window.setInterval(tick, HEARTBEAT_INTERVAL_MS);
		return () => window.clearInterval(id);
	}, [CLAIMS_ENABLED, plannerId, activeClaimsQuery.data, refreshActiveClaims]);

	return {
		enabled: CLAIMS_ENABLED && plannerId !== null,
		isOnline,
		activeClaims,
		pendingClaims,
		acquireClaim,
		releaseClaim,
		batchAcquire,
		batchRelease,
		releaseAll,
		refreshActiveClaims,
	};
}
