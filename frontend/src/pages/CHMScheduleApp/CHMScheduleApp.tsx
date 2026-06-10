import React, { useState, useEffect, useMemo, Suspense, useDeferredValue, useCallback, useRef } from 'react';
import { Box, Typography, Button, keyframes } from '@mui/material';
import { Eye } from 'lucide-react';
import { DragDropContext, DragStart, DropResult, DragUpdate } from '@hello-pangea/dnd';
import usePredictionResults, { QUERY_KEY_PREDICTION_RESULTS } from '../../hooks/usePredictionResults';
import useMachineList from '../../hooks/useMachineList';
import useMOStatus, { normalizeMoKey } from '../../hooks/useMOStatus';
import useRunningProgress from '../../hooks/useRunningProgress';
import useUnscheduledMos, { QUERY_KEY_UNSCHEDULED_MOS } from '../../hooks/useUnscheduledMos';
import useMachineRemainingCapacity from '../../hooks/useMachineRemainingCapacity';
import useSaveSchedule from '../../hooks/useSaveSchedule';
import useFinalizeSchedule, {
	FinalizeConflictError,
	type DuplicateMoDescriptor,
} from '../../hooks/useFinalizeSchedule';
import useResetSchedule from '../../hooks/useResetSchedule';
import useAutoSchedule from '../../hooks/useAutoSchedule';
import { AutoScheduleMode } from '../../hooks/useAutoSchedule';
import useRollbackAutoSchedule from '../../hooks/useRollbackAutoSchedule';
import useExportUnscheduledMos from '../../hooks/useExportUnscheduledMos';
import useAbandonMos from '../../hooks/useAbandonMos';
import usePlannerIdentity from '../../hooks/usePlannerIdentity';
import useSyncQueue from '../../hooks/useSyncQueue';
import useClaims from '../../hooks/useClaims';
import { useQueryClient } from '@tanstack/react-query';
import Spinner from '../../components/widgets/Spinner';
import { useToast } from '../../store/ToastContext';
import {
	Machine,
	ScheduledMO,
	QueueMO,
	QueueFilter,
	Changeovers,
	SchedulePageLocation,
	ScheduleFacilityCode,
} from './types';
import { initialFacilityCodesForPage } from '../../utils/scheduleLocation';
import { PLANNER_IDENTITY_LABEL } from '../../utils/constants';
import {
	transformPredictionData,
	transformUnscheduledMos,
	getSKUColor,
	getEventTypeColorAndLabel,
	calculateChangeoverStats,
	getMachineSeries,
	isDowntimeOrChangeover,
	clearPrintedForMos,
} from './utils';
import Header from './components/Header';
import Toolbar from './components/Toolbar';
import QueuePanel from './components/QueuePanel';
import Footer from './components/Footer';
import GanttChart from './components/GanttChart';
import ScheduleTableWrapper from './components/ScheduleTableWrapper';
import FrozenPeriodDialog from './components/FrozenPeriodDialog';
import SetPickerDialog from './components/SetPickerDialog';
import ChangeoverModal from './components/ChangeoverModal';
import UnsavedChangesDialog from './components/UnsavedChangesDialog';
import MODetailsPanel from './components/MODetailsPanel';
import FilterModal from './components/FilterModal';
import MoveToUnscheduledDialog from './components/MoveToUnscheduledDialog';
import AbandonMOsDialog from './components/AbandonMOsDialog';
import ConflictModal from './components/ConflictModal';
import ConfigMismatchDialog, { ConfigMismatchInfo } from './components/ConfigMismatchDialog';

// Keyframes for animations
const pulseAnimation = keyframes`
  0% {
    box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.7);
  }
  70% {
    box-shadow: 0 0 0 10px rgba(220, 38, 38, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(220, 38, 38, 0);
  }
`;

/**
 * Gantt visual variant. Flip this to roll the whole DataApp back to the legacy ('classic')
 * dense layout if the new design ever needs to be reverted. No UI toggle is exposed to users.
 *
 *   'new'     — single-line pills, two-row header, weekend shading, machine-series groups,
 *               diagonal-stripe downtime, emerald printed badge. (Default — shipped 2026-05-28.)
 *   'classic' — original 5-line cards, dropdown view-mode selector, no weekend shading.
 */
const GANTT_DESIGN_VARIANT: 'new' | 'classic' = 'classic';

// Type for parsed CSV row
type CSVRow = Record<string, string>;

// Helper function to extract just the config part (e.g., "NFLD_M02" -> "M02")
const extractConfigPart = (config: string | undefined | null): string => {
	if (!config) return '';
	if (config.includes('_')) {
		return config.split('_').pop() || config;
	}
	return config;
};

/**
 * True when a queue MO's configuration conflicts with the target machine's
 * configuration (Kari's mismatch warning). Compares only the config part
 * (e.g. "M07") — the location prefix is already split by page so it never
 * enters the check. When either side is unknown/empty we cannot tell, so we
 * return false (no false-positive nag).
 */
const isConfigMismatch = (machineConfig: string | undefined | null, moConfig: string | undefined | null): boolean => {
	const m = extractConfigPart(machineConfig);
	const o = extractConfigPart(moConfig);
	if (!m || !o) return false;
	return m !== o;
};

const CHMScheduleApp: React.FC<{ location?: SchedulePageLocation }> = ({ location }) => {
	const [shuffleMode, setShuffleMode] = useState(false);
	const queryClient = useQueryClient();

	const { data: predictionData, isPending, error, refetch } = usePredictionResults(shuffleMode);
	// Full machine roster from df_machine.csv — used to surface machines that
	// currently carry no MOs (F1). The schedule CSVs alone omit them.
	const { data: machineListData } = useMachineList();
	// MO-status sync (mo_status_1.csv) → Map<mo, isPrinted>; drives the PRINTED badge.
	const { data: moStatusData } = useMOStatus();
	// Live machine-progress sync (df_running_progress.csv) → Map<mo, {completed,target}>;
	// drives the completed/total pair count on each card.
	const { data: runningProgressData } = useRunningProgress();
	const { data: unscheduledMosData, isPending: isUnscheduledMosPending } = useUnscheduledMos();
	const {
		data: machineRemainingCapacityData,
		isError: isMachineCapacityError,
		isPending: isMachineCapacityPending,
	} = useMachineRemainingCapacity();
	const saveScheduleMutation = useSaveSchedule();
	const finalizeScheduleMutation = useFinalizeSchedule();
	const { showToast } = useToast();
	const resetScheduleMutation = useResetSchedule();
	const autoScheduleMutation = useAutoSchedule();
	const rollbackAutoScheduleMutation = useRollbackAutoSchedule();
	const exportUnscheduledMosMutation = useExportUnscheduledMos();
	const abandonMosMutation = useAbandonMos();

	// Multi-user planner identity — gates drag/drop and edit actions per machine.
	// When `location` is undefined (defensive — should not happen in real routes), all
	// machines are treated as editable.
	const { identity, canEditMachine, getMyMachineIdList } = usePlannerIdentity();
	const syncQueueMutation = useSyncQueue();
	const claims = useClaims({ site: location });
	// Conflict modal shown when Finalize is rejected by the backend (HTTP 409).
	const [conflictModalState, setConflictModalState] = useState<{
		open: boolean;
		duplicates: DuplicateMoDescriptor[];
	}>({ open: false, duplicates: [] });
	// Config-mismatch warning (Kari): when a queue MO is scheduled onto a machine
	// whose config differs. Holds the deferred commit until the planner confirms.
	const [configMismatchDialog, setConfigMismatchDialog] = useState<{
		info: ConfigMismatchInfo;
		onProceed: () => void;
	} | null>(null);
	// "My Machines" toggle — only meaningful for Kari/Mark. Hides non-owned machine rows.
	// Default ON for schedulers (per spec §4.1.1: "sees only their assigned machines by default,
	// but can select to view all machines as well"). Other/unknown identity defaults OFF.
	const [myMachinesOnly, setMyMachinesOnly] = useState(() => identity === 'kari' || identity === 'mark');
	// Track if the user has ever toggled this themselves; once they have, we stop syncing the
	// default to identity (otherwise re-opening IdentityModal would flip their choice).
	const myMachinesOnlyTouchedRef = useRef(false);
	useEffect(() => {
		if (!myMachinesOnlyTouchedRef.current) {
			setMyMachinesOnly(identity === 'kari' || identity === 'mark');
		}
	}, [identity]);
	// Gantt visual variant is controlled by the module-level GANTT_DESIGN_VARIANT constant
	// (declared at the top of this file). To revert to the legacy dense layout, change it to 'classic'.
	const ganttDesign = GANTT_DESIGN_VARIANT;
	const canEditMachineInSite = useCallback(
		(machineId: string): boolean => (location ? canEditMachine(machineId, location) : true),
		[canEditMachine, location],
	);

	// Transform unscheduled MOs data when it's available
	const unscheduledMOs = useMemo(() => {
		if (!unscheduledMosData) {
			return [];
		}

		// Ensure it's an array
		const dataArray = Array.isArray(unscheduledMosData) ? unscheduledMosData : [unscheduledMosData];

		// Transform to QueueMO format
		return transformUnscheduledMos(dataArray);
	}, [unscheduledMosData]);

	const [scheduledMOs, setScheduledMOs] = useState<ScheduledMO[]>([]);
	const [queueMOs, setQueueMOs] = useState<QueueMO[]>([]);
	// Store machines in state so we can update them when adding new month
	const [machines, setMachines] = useState<Machine[]>([]);
	// Machines the current planner can edit on this site. Drives the "Add to Machine"
	// dropdown so Kari can't pick Mark's machines (and vice versa).
	const editableMachines = useMemo(
		() => machines.filter((m) => canEditMachineInSite(m.id)),
		[machines, canEditMachineInSite],
	);
	const [selectedMachines, setSelectedMachines] = useState<string[]>([]);
	const [selectedLocations, setSelectedLocations] = useState<ScheduleFacilityCode[]>(() =>
		initialFacilityCodesForPage(location),
	);
	const [queueSearch, setQueueSearch] = useState('');
	const [queueFilter, setQueueFilter] = useState<QueueFilter>({
		priority: 'all',
		set: 'all',
		machineSeries: 'all',
		machineConfig: 'all',
		style: 'all',
		color: 'all',
		size: 'all',
		remainingCapacityMin: 0,
	});
	// Separate filter state for scheduled MOs - keep original filter independent from unscheduled MOs
	const [scheduledSearch, setScheduledSearch] = useState('');
	const [scheduledFilter, setScheduledFilter] = useState<QueueFilter>({
		priority: 'all',
		set: 'all',
		machineSeries: 'all',
		machineConfig: 'all',
		style: 'all',
		color: 'all',
		size: 'all',
		remainingCapacityMin: 0,
	});
	const [machineCapacitySortOrder, setMachineCapacitySortOrder] = useState<'original' | 'asc' | 'desc'>('original');
	const [autoScheduleModeInFlight, setAutoScheduleModeInFlight] = useState<AutoScheduleMode | null>(null);
	// The step the planner picked from the menu, awaiting a machine-set choice.
	const [pendingAutoStep, setPendingAutoStep] = useState<AutoScheduleMode | null>(null);
	// True after a fresh auto-schedule run, until it's undone (enables the Undo button).
	const [canRollbackAutoSchedule, setCanRollbackAutoSchedule] = useState(false);

	// Defer non-critical filter updates for better performance
	// This allows React to prioritize urgent updates over filter computations
	const deferredQueueSearch = useDeferredValue(queueSearch);
	const deferredQueueFilter = useDeferredValue(queueFilter);
	const deferredScheduledSearch = useDeferredValue(scheduledSearch);
	const deferredScheduledFilter = useDeferredValue(scheduledFilter);
	const [scheduledFilterModalOpen, setScheduledFilterModalOpen] = useState<boolean>(false);
	const [scheduledFilterAnchorEl, setScheduledFilterAnchorEl] = useState<HTMLElement | null>(null);
	const [filtersInitialized, setFiltersInitialized] = useState(false);
	const [selectedMO, setSelectedMO] = useState<ScheduledMO | null>(null);
	const [selectedMOs, setSelectedMOs] = useState<Set<string>>(new Set()); // Multi-select state
	const [lastSelectedScheduledMOId, setLastSelectedScheduledMOId] = useState<string | null>(null);
	const [selectedQueueMOs, setSelectedQueueMOs] = useState<Set<string>>(new Set()); // Multi-select state for unscheduled MOs
	const [lastSelectedQueueMOId, setLastSelectedQueueMOId] = useState<string | null>(null);
	const [viewMode, setViewMode] = useState('month');
	const [zoomLevel, setZoomLevel] = useState<number>(0); // Default zoom: 0 (represents 1.0x = current width)
	const [isZoomDragging, setIsZoomDragging] = useState<boolean>(false);
	const zoomThrottleRef = useRef<NodeJS.Timeout | null>(null);
	const hasShownCapacityErrorRef = useRef(false);
	const [baseDate, setBaseDate] = useState<Date>(() => {
		return new Date();
	});

	// Throttled zoom handler to prevent excessive re-renders
	const handleZoomChange = useCallback((newZoom: number) => {
		// Cancel previous throttle
		if (zoomThrottleRef.current) {
			clearTimeout(zoomThrottleRef.current);
		}
		// Throttle updates to every 100ms for smooth performance
		zoomThrottleRef.current = setTimeout(() => {
			setZoomLevel(newZoom);
		}, 100);
	}, []);

	// Handle zoom drag start/end
	const handleZoomDragStart = useCallback(() => {
		setIsZoomDragging(true);
	}, []);

	const handleZoomDragEnd = useCallback(() => {
		setIsZoomDragging(false);
	}, []);

	// Cleanup throttle on unmount
	useEffect(() => {
		return () => {
			if (zoomThrottleRef.current) {
				clearTimeout(zoomThrottleRef.current);
			}
		};
	}, []);
	const [showQueue, setShowQueue] = useState(true);
	const [showChangeoverDetails, setShowChangeoverDetails] = useState(false);
	const [unsavedChangesDialogOpen, setUnsavedChangesDialogOpen] = useState(false);
	const [moveToUnscheduledDialogOpen, setMoveToUnscheduledDialogOpen] = useState(false);
	const [abandonMOsDialogOpen, setAbandonMOsDialogOpen] = useState(false);
	const [moToMove, setMoToMove] = useState<ScheduledMO | null>(null);
	const [highlightedQueueMOIds, setHighlightedQueueMOIds] = useState<Set<string>>(new Set());
	const [overriddenPrintedMOs, setOverriddenPrintedMOs] = useState<Set<string>>(new Set());
	// MO numbers (normalized originalMo) whose printed ticket was invalidated by a cross-machine
	// move this session (BUG-009). Moving an MO to a different machine makes its physical ticket
	// invalid, so is_printed must flip to false. Keyed by MO NUMBER, not segment id, because one
	// MO can render as several Gantt segments (changeover/run/downtime rows) that share a single
	// ticket — they must flip together. This set drives the badge off immediately, survives the
	// 5-minute mo_status sync (which would otherwise re-assert is_printed=1), and is sent to the
	// backend on finalize so the flip persists into mo_status_1.csv. Cleared only when the board
	// reloads fresh from the backend, never on save/finalize.
	const [reprintRequiredMOs, setReprintRequiredMOs] = useState<Set<string>>(new Set());
	// Bulk-move (multi-select → Move to machine) printed-warning state. When any of the
	// selected MOs are printed, this holds them + the target machine until the user confirms.
	const [pendingBulkPrintedMove, setPendingBulkPrintedMove] = useState<{
		printedMOs: ScheduledMO[];
		targetMachineId: string;
	} | null>(null);

	const [draggedMO, setDraggedMO] = useState<ScheduledMO | null>(null);
	const [originalMOs, setOriginalMOs] = useState<ScheduledMO[]>([]);
	const [draggedItem, setDraggedItem] = useState<{ machineId: string; index: number } | null>(null);
	const [dragDestination, setDragDestination] = useState<{ droppableId: string; index: number } | null>(null);
	// BUG-005: GanttChart populates this with a resolver that returns the dropped timestamp from
	// the live pointer position. onDragEnd derives the insert index from it instead of trusting
	// @hello-pangea/dnd's geometry-based destination.index (wrong for absolutely-positioned blocks).
	const dropTimeResolverRef = useRef<((machineId: string, excludeMoId?: string) => number | null) | null>(null);
	const [draggedQueueMO, setDraggedQueueMO] = useState<QueueMO | null>(null);
	const [queueDragPosition, setQueueDragPosition] = useState<{ machineId: string; dropDate: Date } | null>(null);

	// Function to calculate optimal filter defaults that maximize visible scheduled MOs
	// Skip this expensive calculation if filters are already initialized
	const calculateOptimalFilters = useMemo(() => {
		// Early return if not needed
		if (scheduledMOs.length === 0 || machines.length === 0 || filtersInitialized) {
			return null;
		}

		// Skip if there are too many MOs (performance optimization)
		if (scheduledMOs.length > 10000) {
			return null;
		}

		const currentSelectedMachines =
			selectedMachines.length > 0
				? selectedMachines
				: machines.slice(0, Math.min(4, machines.length)).map((m) => m.id);

		// Create machine lookup for this calculation
		const machineLookup = new Map<string, Machine>();
		machines.forEach((m) => machineLookup.set(m.id, m));

		// Helper function to count visible MOs with given filter
		const countVisibleMOs = (filter: QueueFilter) => {
			return scheduledMOs.filter((mo) => {
				if (!currentSelectedMachines.includes(mo.machineId)) return false;

				const machine = machineLookup.get(mo.machineId);
				const moLocation = machine?.facility;
				const moMachineConfig = machine?.config;

				const matchesLocation =
					selectedLocations.length === 0 || selectedLocations.some((code) => code === (moLocation ?? ''));
				const moSet = machine?.set || '';
				const matchesSet =
					filter.set === 'all' ||
					(Array.isArray(filter.set) ? filter.set.includes(moSet) : moSet === filter.set);
				const matchesMachineConfig =
					filter.machineConfig === 'all' ||
					(Array.isArray(filter.machineConfig)
						? filter.machineConfig.includes(moMachineConfig || '')
						: moMachineConfig === filter.machineConfig);
				const matchesStyle =
					filter.style === 'all' ||
					(Array.isArray(filter.style) ? filter.style.includes(mo.style) : mo.style === filter.style);
				const matchesColor =
					filter.color === 'all' ||
					(Array.isArray(filter.color) ? filter.color.includes(mo.color) : mo.color === filter.color);
				const matchesSize =
					filter.size === 'all' ||
					(Array.isArray(filter.size) ? filter.size.includes(mo.size) : mo.size === filter.size);
				const matchesPriority =
					filter.priority === 'all' ||
					(Array.isArray(filter.priority)
						? filter.priority.includes(String(mo.priority))
						: mo.priority === parseInt(filter.priority));

				return (
					matchesLocation &&
					matchesSet &&
					matchesMachineConfig &&
					matchesStyle &&
					matchesColor &&
					matchesSize &&
					matchesPriority
				);
			}).length;
		};

		// Get all unique values for each filter from scheduled MOs
		const scheduledLocations = Array.from(
			new Set(
				scheduledMOs
					.map((mo) => {
						const machine = machineLookup.get(mo.machineId);
						return machine?.facility;
					})
					.filter((loc): loc is string => Boolean(loc)),
			),
		);
		const scheduledMachineConfigs = Array.from(
			new Set(
				scheduledMOs
					.map((mo) => {
						const machine = machineLookup.get(mo.machineId);
						return machine?.config;
					})
					.filter((config): config is string => Boolean(config)),
			),
		);
		const scheduledStyles = Array.from(
			new Set(scheduledMOs.map((mo) => mo.style).filter((style): style is string => Boolean(style))),
		);
		const scheduledColors = Array.from(
			new Set(scheduledMOs.map((mo) => mo.color).filter((color): color is string => Boolean(color))),
		);
		const scheduledSizes = Array.from(
			new Set(scheduledMOs.map((mo) => mo.size).filter((size): size is string => Boolean(size))),
		);
		const scheduledPriorities = Array.from(new Set(scheduledMOs.map((mo) => mo.priority))).sort();

		// Start with 'all' for all filters
		let optimalFilter: QueueFilter = {
			priority: 'all',
			set: 'all',
			machineSeries: 'all',
			machineConfig: 'all',
			style: 'all',
			color: 'all',
			size: 'all',
			remainingCapacityMin: 0,
		};

		// Find the best value for each filter category individually
		// Location
		let maxCount = countVisibleMOs(optimalFilter);
		for (const location of scheduledLocations) {
			const testFilter = { ...optimalFilter, location };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		// Machine Config
		for (const config of scheduledMachineConfigs) {
			const testFilter = { ...optimalFilter, machineConfig: config };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		// Style
		for (const style of scheduledStyles) {
			const testFilter = { ...optimalFilter, style };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		// Color
		for (const color of scheduledColors) {
			const testFilter = { ...optimalFilter, color };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		// Size
		for (const size of scheduledSizes) {
			const testFilter = { ...optimalFilter, size };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		// Priority
		for (const priority of scheduledPriorities) {
			const testFilter = { ...optimalFilter, priority: String(priority) };
			const count = countVisibleMOs(testFilter);
			if (count > maxCount) {
				maxCount = count;
				optimalFilter = testFilter;
			}
		}

		return optimalFilter;
	}, [scheduledMOs, machines, selectedMachines, selectedLocations, filtersInitialized]);

	const update = (data?: CSVRow[]) => {
		if (!data) {
			return;
		}

		// Ensure it's an array (should already be an array from the hook)
		const dataArray = Array.isArray(data) ? data : [data];

		const transformed = transformPredictionData(dataArray);

		const transformedData = { ...transformed, queueMOs: [] };

		// Filter out downtime and changeover when loading intermediate schedule
		const filteredMOs = shuffleMode
			? transformedData.scheduledMOs.filter((mo) => !isDowntimeOrChangeover(mo.event_type))
			: transformedData.scheduledMOs;

		setScheduledMOs(filteredMOs);
		setMachines(transformedData.machines);

		const today = new Date();
		setBaseDate(new Date(today.getFullYear(), today.getMonth(), 1));
	};

	useEffect(() => {
		update(predictionData);
	}, [predictionData]);

	// F1: union the full machine roster (df_machine.csv) into `machines` so every
	// machine for the site shows up — including ones the sync dropped because all
	// their MOs finished. These extra rows carry no MOs and render as empty,
	// droppable rows so a planner can add MOs to them. Pure display — no CSV write.
	// Depends on predictionData too: update() resets `machines` to the schedule-
	// derived set on each refresh, so we must re-append the empty machines after.
	//
	// We also ENRICH the schedule-derived machines with the roster's set_id and
	// primary_user (owner): the schedule CSV (df_schedule_final) carries no set_id
	// column, so transformPredictionData leaves machine.set empty — which made the
	// "Set" filter come up empty. df_machine.csv is the source of truth for both,
	// so copy them onto every machine the schedule already produced.
	useEffect(() => {
		if (!machineListData || machineListData.length === 0) return;
		setMachines((prev) => {
			const rosterById = new Map(machineListData.map((m) => [m.id, m]));
			const enriched = prev.map((m) => {
				const r = rosterById.get(m.id);
				if (!r) return m;
				if (m.set && m.owner) return m;
				return { ...m, set: m.set || r.set, owner: m.owner || r.owner };
			});
			const have = new Set(prev.map((m) => m.id));
			const additions = machineListData.filter((m) => !have.has(m.id));
			return additions.length === 0 ? enriched : [...enriched, ...additions];
		});
	}, [machineListData, predictionData]);

	// Enrich scheduled MOs with the two 5-minute sync tables that aren't columns on
	// the schedule CSV: the PRINTED flag (mo_status_1.csv) and the live pair-progress
	// (df_running_progress.csv). Both join by raw MO id (originalMo).
	//
	// Like the machine-roster enrichment above, this depends on predictionData so it
	// re-applies after update() rebuilds scheduledMOs from a fresh schedule. update()
	// runs first (declared earlier) and sets scheduledMOs to a plain value; the
	// functional updater here then receives that fresh array within the same batch.
	//
	// Progress fill rules (Fuge): a running MO shows its completed_pieces; a scheduled
	// MO with no running reading is "future" → 0; a queue/other MO stays untouched.
	useEffect(() => {
		if (!moStatusData && !runningProgressData) return;
		setScheduledMOs((prev) =>
			prev.map((mo) => {
				const key = normalizeMoKey(mo.originalMo);
				// A cross-machine move this session invalidates the printed ticket (BUG-009):
				// force the badge off and ignore the synced is_printed until finalize persists
				// the flip into mo_status_1.csv (after which the sync naturally reads false).
				// Keyed by MO number, so every Gantt segment of a split MO (changeover/run/
				// downtime rows share one originalMo + one physical ticket) flips together.
				const printed = reprintRequiredMOs.has(key)
					? false
					: moStatusData?.has(key)
						? moStatusData.get(key)!
						: mo.printed;
				let completedPairs = mo.completedPairs;
				// Changeover/downtime blocks aren't real work orders — leave their pair
				// count alone (no "0/0" on a changeover).
				if (runningProgressData && !isDowntimeOrChangeover(mo.event_type)) {
					const progress = runningProgressData.get(key);
					completedPairs = progress ? progress.completed : 0;
				}
				if (printed === mo.printed && completedPairs === mo.completedPairs) return mo;
				return { ...mo, printed, completedPairs };
			}),
		);
	}, [moStatusData, runningProgressData, predictionData, reprintRequiredMOs]);

	// Update queueMOs when unscheduled MOs data changes
	useEffect(() => {
		if (unscheduledMOs.length > 0) {
			setQueueMOs(unscheduledMOs);
		}
	}, [unscheduledMOs]);

	// Set optimal filter defaults when data is ready
	useEffect(() => {
		if (calculateOptimalFilters && !filtersInitialized && scheduledMOs.length > 0 && machines.length > 0) {
			setQueueFilter(calculateOptimalFilters);
			setFiltersInitialized(true);
		}
	}, [calculateOptimalFilters, filtersInitialized, scheduledMOs.length, machines.length]);

	// Memoize changeover statistics calculation
	// Calculate changeovers from filtered visible MOs

	// Create machine lookup map for O(1) access instead of O(n) find
	const machineMap = useMemo(() => {
		const map = new Map<string, Machine>();
		machines.forEach((machine) => {
			map.set(machine.id, machine);
		});
		return map;
	}, [machines]);

	const machineRemainingCapacityMap = useMemo(() => {
		const map = new Map<string, number>();
		if (!machineRemainingCapacityData || machineRemainingCapacityData.length === 0) {
			return map;
		}

		machineRemainingCapacityData.forEach((row) => {
			const machineId = (row.machine_id || row.machineId || '').trim();
			const rawCapacity = (row.remaining_days ?? '0').trim();
			if (!machineId) return;

			const numericCapacity = Number(rawCapacity.replace('%', ''));
			if (!Number.isFinite(numericCapacity)) return;
			map.set(machineId, Math.max(0, Math.min(100, Math.round(numericCapacity))));
		});

		return map;
	}, [machineRemainingCapacityData]);

	useEffect(() => {
		if (isMachineCapacityError && !hasShownCapacityErrorRef.current) {
			showToast('Unable to fetch capacity percent', 'error');
			hasShownCapacityErrorRef.current = true;
		}
		if (!isMachineCapacityError) {
			hasShownCapacityErrorRef.current = false;
		}
	}, [isMachineCapacityError, showToast]);

	const scheduledFilterCriteria = useMemo(() => {
		const machineSeriesFilter = deferredScheduledFilter.machineSeries;
		const setFilter = deferredScheduledFilter.set;
		const machineConfigFilter = deferredScheduledFilter.machineConfig;
		const styleFilter = deferredScheduledFilter.style;
		const colorFilter = deferredScheduledFilter.color;
		const sizeFilter = deferredScheduledFilter.size;
		const priorityFilter = deferredScheduledFilter.priority;

		return {
			searchTerm: deferredScheduledSearch.toLowerCase(),
			hasSearch: deferredScheduledSearch.length > 0,
			machineSeriesFilter,
			setFilter,
			machineConfigFilter,
			styleFilter,
			colorFilter,
			sizeFilter,
			priorityFilter,
			machineSeriesSet: Array.isArray(machineSeriesFilter) ? new Set(machineSeriesFilter) : null,
			setSet: Array.isArray(setFilter) ? new Set(setFilter) : null,
			machineConfigSet: Array.isArray(machineConfigFilter) ? new Set(machineConfigFilter) : null,
			styleSet: Array.isArray(styleFilter) ? new Set(styleFilter) : null,
			colorSet: Array.isArray(colorFilter) ? new Set(colorFilter) : null,
			sizeSet: Array.isArray(sizeFilter) ? new Set(sizeFilter) : null,
			prioritySet: Array.isArray(priorityFilter) ? new Set(priorityFilter) : null,
			priorityExact:
				typeof priorityFilter === 'string' && priorityFilter !== 'all'
					? Number.parseInt(priorityFilter, 10)
					: null,
		};
	}, [deferredScheduledSearch, deferredScheduledFilter]);

	const checkMOMatchesFilter = useCallback(
		(mo: ScheduledMO): boolean => {
			const machine = machineMap.get(mo.machineId);
			if (!machine) return false;

			const {
				searchTerm,
				hasSearch,
				machineSeriesFilter,
				setFilter,
				machineConfigFilter,
				styleFilter,
				colorFilter,
				sizeFilter,
				priorityFilter,
				machineSeriesSet,
				setSet,
				machineConfigSet,
				styleSet,
				colorSet,
				sizeSet,
				prioritySet,
				priorityExact,
			} = scheduledFilterCriteria;

			// Search filter - search across Machine ID, MO ID, SKU, Style, and Color
			if (hasSearch) {
				const moIdLower = mo.id?.toLowerCase() || '';
				const moSkuLower = mo.sku?.toLowerCase() || '';
				const moStyleLower = mo.style?.toLowerCase() || '';
				const moColorLower = mo.color?.toLowerCase() || '';
				const machineIdLower = mo.machineId?.toLowerCase() || '';

				if (
					!moIdLower.includes(searchTerm) &&
					!moSkuLower.includes(searchTerm) &&
					!moStyleLower.includes(searchTerm) &&
					!moColorLower.includes(searchTerm) &&
					!machineIdLower.includes(searchTerm)
				) {
					return false;
				}
			}

			// Machine Series filter
			const moMachineSeries = getMachineSeries(machine.id);
			if (machineSeriesFilter !== 'all') {
				if (
					machineSeriesSet ? !machineSeriesSet.has(moMachineSeries) : moMachineSeries !== machineSeriesFilter
				) {
					return false;
				}
			}

			// Set filter
			const moSet = machine.set || '';
			if (setFilter !== 'all') {
				if (setSet ? !setSet.has(moSet) : moSet !== setFilter) {
					return false;
				}
			}

			// Machine config filter - normalize machine config for comparison
			const moMachineConfig = extractConfigPart(machine.config);
			if (machineConfigFilter !== 'all') {
				if (
					machineConfigSet ? !machineConfigSet.has(moMachineConfig) : moMachineConfig !== machineConfigFilter
				) {
					return false;
				}
			}

			// Style filter
			if (styleFilter !== 'all') {
				if (styleSet ? !styleSet.has(mo.style) : mo.style !== styleFilter) {
					return false;
				}
			}

			// Color filter
			if (colorFilter !== 'all') {
				if (colorSet ? !colorSet.has(mo.color) : mo.color !== colorFilter) {
					return false;
				}
			}

			// Size filter
			if (sizeFilter !== 'all') {
				if (sizeSet ? !sizeSet.has(mo.size) : mo.size !== sizeFilter) {
					return false;
				}
			}

			// Priority filter
			if (priorityFilter !== 'all') {
				const moPriorityStr = String(mo.priority);
				if (
					prioritySet
						? !prioritySet.has(moPriorityStr)
						: priorityExact !== null && mo.priority !== priorityExact
				) {
					return false;
				}
			}

			return true;
		},
		[machineMap, scheduledFilterCriteria],
	);

	const visibleMOs = useMemo(() => {
		const minRemainingCapacity = deferredScheduledFilter.remainingCapacityMin ?? 0;
		const selectedMachineSet = selectedMachines.length > 0 ? new Set(selectedMachines) : null;
		const selectedLocationSet = selectedLocations.length > 0 ? new Set(selectedLocations) : null;

		return scheduledMOs
			.filter((mo) => {
				const machine = machineMap.get(mo.machineId);
				if (!machine) return false;

				if (selectedMachineSet && !selectedMachineSet.has(mo.machineId)) {
					return false;
				}

				const moLocation = machine.facility;
				if (selectedLocationSet && !selectedLocationSet.has((moLocation ?? '') as ScheduleFacilityCode)) {
					return false;
				}

				const machineRemainingCapacity = machineRemainingCapacityMap.get(mo.machineId) ?? 0;
				if (machineRemainingCapacity < minRemainingCapacity) {
					return false;
				}

				return true;
			})
			.map((mo) => ({
				mo,
				matchesFilter: checkMOMatchesFilter(mo),
			}));
	}, [
		scheduledMOs,
		selectedMachines,
		selectedLocations,
		machineMap,
		machineRemainingCapacityMap,
		deferredScheduledFilter.remainingCapacityMin,
		checkMOMatchesFilter,
	]);

	// Check if scheduled filters are active
	const hasActiveScheduledFilters = useMemo(() => {
		if (scheduledSearch && scheduledSearch.trim().length > 0) return true;
		if (selectedMachines.length > 0) return true;
		return (
			scheduledFilter.priority !== 'all' ||
			scheduledFilter.set !== 'all' ||
			scheduledFilter.machineSeries !== 'all' ||
			scheduledFilter.machineConfig !== 'all' ||
			scheduledFilter.style !== 'all' ||
			scheduledFilter.color !== 'all' ||
			scheduledFilter.size !== 'all' ||
			scheduledFilter.remainingCapacityMin > 0
		);
	}, [scheduledSearch, scheduledFilter, selectedMachines]);

	// Memoize visible machines - include remaining capacity sorting behavior
	const visibleMachines = useMemo(() => {
		// Machines that have at least one MO matching the current scheduled filters.
		const visibleMachineIds = new Set(
			visibleMOs.filter((item) => item.matchesFilter !== false).map((item) => item.mo.machineId),
		);
		// Machines that currently carry NO MOs at all. The schedule CSV omits these,
		// but df_machine.csv (unioned into `machines`) still lists them. They must
		// stay visible so a planner can drop new MOs onto them (F1). MO-level content
		// filters (style/color/size/priority/search-on-MO) can't apply to a machine
		// with no MOs, so empty machines are gated only by machine-level filters.
		const machinesWithAnyMO = new Set(scheduledMOs.map((mo) => mo.machineId));
		const selectedMachineSet = selectedMachines.length > 0 ? new Set(selectedMachines) : null;
		const selectedLocationSet = selectedLocations.length > 0 ? new Set(selectedLocations) : null;
		const scheduledSearchTerm = deferredScheduledSearch.trim().toLowerCase();

		const emptyMachinePassesFilters = (m: Machine): boolean => {
			if (selectedLocationSet && !selectedLocationSet.has((m.facility ?? '') as ScheduleFacilityCode)) {
				return false;
			}
			if (selectedMachineSet && !selectedMachineSet.has(m.id)) return false;

			const f = deferredScheduledFilter;
			if (f.set !== 'all') {
				const ms = m.set || '';
				if (Array.isArray(f.set) ? !f.set.includes(ms) : ms !== f.set) return false;
			}
			if (f.machineConfig !== 'all') {
				const mc = extractConfigPart(m.config);
				if (Array.isArray(f.machineConfig) ? !f.machineConfig.includes(mc) : mc !== f.machineConfig) {
					return false;
				}
			}
			if (f.machineSeries !== 'all') {
				const series = getMachineSeries(m.id);
				if (Array.isArray(f.machineSeries) ? !f.machineSeries.includes(series) : series !== f.machineSeries) {
					return false;
				}
			}
			// A search term that targets MO fields shouldn't surface empty machines
			// unless the term matches the machine id itself.
			if (scheduledSearchTerm && !m.id.toLowerCase().includes(scheduledSearchTerm)) return false;
			return true;
		};

		let filteredMachines = machines.filter((m) =>
			machinesWithAnyMO.has(m.id) ? visibleMachineIds.has(m.id) : emptyMachinePassesFilters(m),
		);

		// Multi-user "My Machines" filter: when the toggle is on, only show machines
		// the current planner can edit. Hidden entirely (not greyed) per request.
		if (myMachinesOnly && (identity === 'kari' || identity === 'mark')) {
			filteredMachines = filteredMachines.filter((m) => canEditMachineInSite(m.id));
		}

		if (machineCapacitySortOrder === 'asc' || machineCapacitySortOrder === 'desc') {
			return filteredMachines.sort((a, b) => {
				const capacityA = machineRemainingCapacityMap.get(a.id) ?? -1;
				const capacityB = machineRemainingCapacityMap.get(b.id) ?? -1;
				if (capacityA === capacityB) {
					return a.id.localeCompare(b.id);
				}
				return machineCapacitySortOrder === 'asc' ? capacityA - capacityB : capacityB - capacityA;
			});
		}

		return filteredMachines.sort((a, b) => a.id.localeCompare(b.id));
	}, [
		machines,
		visibleMOs,
		scheduledMOs,
		selectedMachines,
		selectedLocations,
		deferredScheduledSearch,
		deferredScheduledFilter,
		machineRemainingCapacityMap,
		machineCapacitySortOrder,
		myMachinesOnly,
		identity,
		canEditMachineInSite,
	]);

	const scrollToMOId = useMemo(() => {
		return visibleMOs.find((item) => item.matchesFilter !== false)?.mo.id ?? null;
	}, [visibleMOs]);

	const matchingVisibleMOsCount = useMemo(
		() => visibleMOs.filter((item) => item.matchesFilter !== false).length,
		[visibleMOs],
	);

	const scheduledQuantity = useMemo(
		() =>
			visibleMOs
				.filter((item) => item.matchesFilter !== false)
				.reduce((sum, item) => sum + (Number.isFinite(item.mo.quantity) ? item.mo.quantity : 0), 0),
		[visibleMOs],
	);

	const scheduledScrollTrigger = useMemo(
		() =>
			[
				deferredScheduledSearch,
				JSON.stringify(deferredScheduledFilter),
				selectedMachines.join(','),
				selectedLocations.join(','),
			].join('|'),
		[deferredScheduledSearch, deferredScheduledFilter, selectedMachines, selectedLocations],
	);

	// Calculate changeovers from all scheduled MOs (not filtered)
	const changeovers: Changeovers = useMemo(() => {
		// Use all scheduledMOs for changeover calculations
		if (scheduledMOs.length === 0 || machines.length === 0) {
			return {
				total: 0,
				style: 0,
				color: 0,
				size: 0,
				perDay: 0,
				perMonth: 0,
				byLocation: {},
				byDay: {},
				byStyle: {},
			};
		}

		const stats = calculateChangeoverStats(scheduledMOs, machines);

		// Count changeovers by type from all MOs
		const changeoverMOs = scheduledMOs.filter((mo) => {
			const eventType = mo.event_type?.toLowerCase();
			return (
				eventType === 'changeover_size' || eventType === 'changeover_color' || eventType === 'changeover_style'
			);
		});

		const styleCount = changeoverMOs.filter((mo) => mo.event_type?.toLowerCase() === 'changeover_style').length;
		const colorCount = changeoverMOs.filter((mo) => mo.event_type?.toLowerCase() === 'changeover_color').length;
		const sizeCount = changeoverMOs.filter((mo) => mo.event_type?.toLowerCase() === 'changeover_size').length;

		return {
			total: changeoverMOs.length,
			style: styleCount,
			color: colorCount,
			size: sizeCount,
			perDay: stats.perDay,
			perMonth: stats.perMonth,
			byLocation: stats.byLocation,
			byDay: stats.byDay,
			byStyle: stats.byStyle,
		};
	}, [scheduledMOs, machines]);

	// Calculate unique filter options from both queueMOs and scheduledMOs
	// Optimized with Sets and single pass where possible
	const filterOptions = useMemo(() => {
		// Use Sets for O(1) lookups and automatic deduplication
		const locationSet = new Set<string>();
		const setSet = new Set<string>();
		const machineSeriesSet = new Set<string>();
		const machineConfigSet = new Set<string>();
		const styleSet = new Set<string>();
		const colorSet = new Set<string>();
		const sizeSet = new Set<string>();
		const prioritySet = new Set<number>();

		// Process queueMOs
		for (const mo of queueMOs) {
			if (mo.location) locationSet.add(mo.location);
			if (mo.machineConfig) {
				// Extract just the config part to avoid duplicates like "NFLD_M02" and "M02"
				const configPart = extractConfigPart(mo.machineConfig);
				machineConfigSet.add(configPart);
			}
			if (mo.style) styleSet.add(mo.style);
			if (mo.color) colorSet.add(mo.color);
			if (mo.size) sizeSet.add(mo.size);
			if (mo.priority !== undefined && mo.priority !== null) {
				prioritySet.add(mo.priority);
			}
		}

		// Process scheduledMOs and machines
		for (const mo of scheduledMOs) {
			const machine = machineMap.get(mo.machineId);
			if (machine) {
				if (machine.facility) locationSet.add(machine.facility);
				if (machine.set) setSet.add(machine.set);
				if (machine.config) {
					// Extract just the config part to avoid duplicates
					const configPart = extractConfigPart(machine.config);
					machineConfigSet.add(configPart);
				}
				machineSeriesSet.add(getMachineSeries(machine.id));
			}
			if (mo.style) styleSet.add(mo.style);
			if (mo.color) colorSet.add(mo.color);
			if (mo.size) sizeSet.add(mo.size);
			if (mo.priority !== undefined && mo.priority !== null) {
				prioritySet.add(mo.priority);
			}
		}

		// Also process all machines to get complete filter options
		for (const machine of machines) {
			if (machine.facility) locationSet.add(machine.facility);
			if (machine.set) setSet.add(machine.set);
			if (machine.config) {
				// Extract just the config part to avoid duplicates
				const configPart = extractConfigPart(machine.config);
				machineConfigSet.add(configPart);
			}
			machineSeriesSet.add(getMachineSeries(machine.id));
		}

		// Convert to sorted arrays
		return {
			locations: Array.from(locationSet).sort(),
			sets: Array.from(setSet).sort(),
			machineSeries: Array.from(machineSeriesSet).sort(),
			machineConfigs: Array.from(machineConfigSet).sort(),
			styles: Array.from(styleSet).sort(),
			colors: Array.from(colorSet).sort(),
			sizes: Array.from(sizeSet).sort(),
			priorities: Array.from(prioritySet)
				.sort((a, b) => a - b)
				.map((p) => String(p)), // Convert to strings for consistency with filter values
		};
	}, [queueMOs, scheduledMOs, machines, machineMap]);

	const queueFilterCriteria = useMemo(() => {
		const searchTerm = deferredQueueSearch.toLowerCase();
		const hasSearch = deferredQueueSearch.length > 0;
		const setFilter = deferredQueueFilter.set;
		const priorityFilter = deferredQueueFilter.priority;
		const machineSeriesFilter = deferredQueueFilter.machineSeries;
		const machineConfigFilter = deferredQueueFilter.machineConfig;
		const styleFilter = deferredQueueFilter.style;
		const colorFilter = deferredQueueFilter.color;
		const sizeFilter = deferredQueueFilter.size;

		return {
			searchTerm,
			hasSearch,
			setFilter,
			priorityFilter,
			machineSeriesFilter,
			machineConfigFilter,
			styleFilter,
			colorFilter,
			sizeFilter,
			setSet: Array.isArray(setFilter) ? new Set(setFilter) : null,
			prioritySet: Array.isArray(priorityFilter) ? new Set(priorityFilter) : null,
			machineSeriesSet: Array.isArray(machineSeriesFilter) ? new Set(machineSeriesFilter) : null,
			machineConfigSet: Array.isArray(machineConfigFilter) ? new Set(machineConfigFilter) : null,
			styleSet: Array.isArray(styleFilter) ? new Set(styleFilter) : null,
			colorSet: Array.isArray(colorFilter) ? new Set(colorFilter) : null,
			sizeSet: Array.isArray(sizeFilter) ? new Set(sizeFilter) : null,
			selectedMachineSet: selectedMachines.length > 0 ? new Set(selectedMachines) : null,
			selectedLocationSet: selectedLocations.length > 0 ? new Set(selectedLocations) : null,
			priorityExact:
				typeof priorityFilter === 'string' && priorityFilter !== 'all'
					? Number.parseInt(priorityFilter, 10)
					: null,
		};
	}, [deferredQueueSearch, deferredQueueFilter, selectedMachines, selectedLocations]);

	const queueMachineCompatibility = useMemo(() => {
		const byConfig = new Map<
			string,
			{ sets: Set<string>; series: Set<string>; machineIds: string[]; machineIdsLower: string[] }
		>();

		for (const machine of machines) {
			const configPart = extractConfigPart(machine.config);
			if (!configPart) continue;

			let entry = byConfig.get(configPart);
			if (!entry) {
				entry = { sets: new Set(), series: new Set(), machineIds: [], machineIdsLower: [] };
				byConfig.set(configPart, entry);
			}

			if (machine.set) entry.sets.add(machine.set);
			entry.series.add(getMachineSeries(machine.id));
			entry.machineIds.push(machine.id);
			entry.machineIdsLower.push(machine.id.toLowerCase());
		}

		return byConfig;
	}, [machines]);

	// Helper function to check if a queue MO matches the full unscheduled filter criteria
	const checkQueueMOMatchesFilter = useCallback(
		(mo: QueueMO): boolean => {
			const {
				searchTerm,
				hasSearch,
				setFilter,
				priorityFilter,
				machineSeriesFilter,
				machineConfigFilter,
				styleFilter,
				colorFilter,
				sizeFilter,
				setSet,
				prioritySet,
				machineSeriesSet,
				machineConfigSet,
				styleSet,
				colorSet,
				sizeSet,
				selectedMachineSet,
				selectedLocationSet,
				priorityExact,
			} = queueFilterCriteria;
			const moConfigPart = extractConfigPart(mo.machineConfig);
			const compatibleMachines = moConfigPart ? queueMachineCompatibility.get(moConfigPart) : undefined;

			// Global location toggle filter
			if (selectedLocationSet) {
				const moLocation = mo.location || '';
				if (!selectedLocationSet.has(moLocation as ScheduleFacilityCode)) {
					return false;
				}
			}

			// Set filter (for unscheduled MOs inferred from compatible machine set values)
			if (setFilter !== 'all') {
				const hasSetMatch = setSet
					? Array.from(compatibleMachines?.sets ?? []).some((machineSetValue) => setSet.has(machineSetValue))
					: typeof setFilter === 'string' && Boolean(compatibleMachines?.sets.has(setFilter));
				if (!hasSetMatch) {
					return false;
				}
			}

			// Machine selection filter: unscheduled MOs are matched by compatible machine config
			if (selectedMachineSet) {
				const hasMachineMatch = (compatibleMachines?.machineIds ?? []).some((machineId) =>
					selectedMachineSet.has(machineId),
				);
				if (!hasMachineMatch) {
					return false;
				}
			}

			// Search filter - search across Machine ID, MO ID, SKU, Style, and Color
			if (hasSearch) {
				const moIdLower = mo.id?.toLowerCase() || '';
				const moSkuLower = mo.sku?.toLowerCase() || '';
				const moStyleLower = mo.style?.toLowerCase() || '';
				const moColorLower = mo.color?.toLowerCase() || '';

				// Search in machine IDs compatible with this MO config
				const machineMatch = (compatibleMachines?.machineIdsLower ?? []).some((machineId) =>
					machineId.includes(searchTerm),
				);

				if (
					!moIdLower.includes(searchTerm) &&
					!moSkuLower.includes(searchTerm) &&
					!moStyleLower.includes(searchTerm) &&
					!moColorLower.includes(searchTerm) &&
					!machineMatch
				) {
					return false;
				}
			}

			// Machine series filter
			if (machineSeriesFilter !== 'all') {
				const hasSeriesMatch = machineSeriesSet
					? Array.from(compatibleMachines?.series ?? []).some((series) => machineSeriesSet.has(series))
					: typeof machineSeriesFilter === 'string' &&
						Boolean(compatibleMachines?.series.has(machineSeriesFilter));
				if (!hasSeriesMatch) {
					return false;
				}
			}

			// Priority filter
			if (priorityFilter !== 'all') {
				const moPriorityStr = String(mo.priority);
				if (
					prioritySet
						? !prioritySet.has(moPriorityStr)
						: priorityExact !== null && mo.priority !== priorityExact
				) {
					return false;
				}
			}

			// Machine config filter - normalize machine config for comparison
			if (machineConfigFilter !== 'all') {
				if (machineConfigSet ? !machineConfigSet.has(moConfigPart) : moConfigPart !== machineConfigFilter) {
					return false;
				}
			}

			// Style filter
			if (styleFilter !== 'all') {
				if (styleSet ? !styleSet.has(mo.style) : mo.style !== styleFilter) {
					return false;
				}
			}

			// Color filter
			if (colorFilter !== 'all') {
				if (colorSet ? !colorSet.has(mo.color) : mo.color !== colorFilter) {
					return false;
				}
			}

			// Size filter
			if (sizeFilter !== 'all') {
				if (sizeSet ? !sizeSet.has(mo.size) : mo.size !== sizeFilter) {
					return false;
				}
			}

			return true;
		},
		[queueFilterCriteria, queueMachineCompatibility],
	);

	// Memoize filtered queue - fully filter unscheduled MOs by all active criteria.
	// Layer 3: also hide MOs that are actively claimed by ANY planner. Claims by the
	// current planner are typically already reflected in scheduledMOs (so they're not
	// in queueMOs to begin with), but we still strip them for safety in case the queue
	// CSV is stale.
	const filteredQueue = useMemo(() => {
		return queueMOs.filter((mo) => {
			if (!checkQueueMOMatchesFilter(mo)) return false;
			if (claims.activeClaims.size > 0) {
				// MO ids in the queue are like "MO3442142"; claim keys use the bare number.
				// Strip the "MO" prefix when looking up.
				const normalized = mo.originalMo ?? mo.id.replace(/^MO/i, '');
				if (claims.activeClaims.has(normalized) || claims.activeClaims.has(mo.id)) {
					return false;
				}
			}
			return true;
		});
	}, [queueMOs, checkQueueMOMatchesFilter, claims.activeClaims]);

	const unscheduledQuantity = useMemo(
		() =>
			filteredQueue.reduce(
				(sum, mo) => sum + (Number.isFinite(mo.quantity) ? mo.quantity : 0),
				0,
			),
		[filteredQueue],
	);

	// Memoize date range calculation
	const dateRangeData = useMemo(() => {
		let startDate: Date;
		let endDate: Date;
		let numDays: number;
		let dates: Date[] = [];
		let hours: Date[] = []; // For hourly view

		if (viewMode === 'day') {
			// For day view, show all days of the current month
			startDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
			endDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
			numDays = endDate.getDate();
			dates = Array.from({ length: numDays }, (_, i) => {
				const date = new Date(baseDate.getFullYear(), baseDate.getMonth(), i + 1);
				return date;
			});
		} else if (viewMode === 'hourly') {
			// For hourly view, show all days of the month with hourly granularity
			startDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
			endDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
			numDays = endDate.getDate();
			dates = Array.from({ length: numDays }, (_, i) => {
				const date = new Date(baseDate.getFullYear(), baseDate.getMonth(), i + 1);
				return date;
			});
			// Generate all hours for the month (24 hours per day)
			hours = [];
			for (let day = 0; day < numDays; day++) {
				const dayDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), day + 1);
				for (let hour = 0; hour < 24; hour++) {
					const hourDate = new Date(dayDate);
					hourDate.setHours(hour, 0, 0, 0);
					hours.push(hourDate);
				}
			}
		} else {
			// For month view, show current month + 2 future months (3 months total)
			startDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
			// End date is the last day of the 3rd month (2 months into the future)
			// Set to end of day to ensure current time is always included
			const endMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 3, 0);
			endDate = new Date(endMonth);
			endDate.setHours(23, 59, 59, 999);
			// Calculate total days across all 3 months
			const daysInMonth1 = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0).getDate();
			const daysInMonth2 = new Date(baseDate.getFullYear(), baseDate.getMonth() + 2, 0).getDate();
			const daysInMonth3 = new Date(baseDate.getFullYear(), baseDate.getMonth() + 3, 0).getDate();
			numDays = daysInMonth1 + daysInMonth2 + daysInMonth3;

			// Generate dates for all 3 months
			dates = [];
			for (let monthOffset = 0; monthOffset < 3; monthOffset++) {
				const daysInMonth = new Date(
					baseDate.getFullYear(),
					baseDate.getMonth() + monthOffset + 1,
					0,
				).getDate();
				for (let day = 1; day <= daysInMonth; day++) {
					const date = new Date(baseDate.getFullYear(), baseDate.getMonth() + monthOffset, day);
					dates.push(date);
				}
			}
		}

		return { startDate, endDate, numDays, dates, hours };
	}, [viewMode, baseDate]);

	const {
		startDate: timelineStart,
		endDate: timelineEnd,
		numDays,
		dates: dateRange,
		hours: hourRange,
	} = dateRangeData;
	const dayColumnWidth = 200;

	// Navigation helpers removed - user can scroll to see all dates

	const handleViewModeChange = useCallback((mode: string) => {
		setViewMode(mode);
		setZoomLevel(0); // Reset zoom to 0 when view mode changes

		// Set baseDate to current month when switching views
		const today = new Date();
		setBaseDate(new Date(today.getFullYear(), today.getMonth(), 1));
	}, []);

	// Save handler - persists current schedule state
	const handleSave = useCallback(async () => {
		// Confirmation dialog
		const confirmed = window.confirm(
			`Save ${scheduledMOs.length} scheduled MOs?\n\n` +
				'This will persist your current schedule modifications to the backend.',
		);

		if (!confirmed) {
			return;
		}

		try {
			// Deep clone current state for saving
			const moToSave = scheduledMOs.map((mo) => ({
				...mo,
				startTime: new Date(mo.startTime),
				endTime: new Date(mo.endTime),
			}));

			// Deep clone queueMOs for saving
			const queueMOsToSave = queueMOs.map((mo) => ({
				...mo,
				dueDate: new Date(mo.dueDate),
			}));

			// Call save mutation
			await saveScheduleMutation.mutateAsync({
				scheduledMOs: moToSave,
				machines: machines,
				queueMOs: queueMOsToSave,
			});

			// Update originalMOs so Reset works correctly
			setOriginalMOs(moToSave);
			setOverriddenPrintedMOs(new Set());
			// Clear selection after successful save
			setSelectedMOs(new Set());
			setSelectedMO(null);
			setSelectedQueueMOs(new Set());
			showToast('Schedule saved successfully!', 'success');
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			showToast(`Failed to save schedule: ${errorMessage}`, 'error');
		}
	}, [scheduledMOs, machines, queueMOs, saveScheduleMutation, showToast]);

	// Finalize handler - saves schedule to final path
	const handleFinalize = useCallback(async (skipConfirm: boolean = false) => {
		// Confirmation dialog (skipped when called from the conflict-resolution flow, where the
		// user has already committed via "Remove and Finalize").
		if (!skipConfirm) {
			const confirmed = window.confirm(
				`Finalize ${scheduledMOs.length} scheduled MOs?\n\n` +
					'This will save the schedule to the final path and make it permanent.',
			);

			if (!confirmed) {
				return;
			}
		}

		try {
			// Deep clone current state for finalizing
			const moToFinalize = scheduledMOs.map((mo) => ({
				...mo,
				startTime: new Date(mo.startTime),
				endTime: new Date(mo.endTime),
			}));

			// Deep clone queueMOs for finalizing
			const queueMOsToFinalize = queueMOs.map((mo) => ({
				...mo,
				dueDate: new Date(mo.dueDate),
			}));

			// MO numbers whose printed ticket was invalidated by a cross-machine move this
			// session (BUG-009). The backend flips is_printed=0 for these in mo_status_1.csv so
			// the badge stays off after the next sync / a reload — not just in this session.
			const reprintMos = Array.from(reprintRequiredMOs);

			// Call finalize mutation
			await finalizeScheduleMutation.mutateAsync({
				scheduledMOs: moToFinalize,
				machines: machines,
				queueMOs: queueMOsToFinalize,
				reprintMos,
			});

			// Update originalMOs so Reset works correctly
			setOriginalMOs(moToFinalize);
			setOverriddenPrintedMOs(new Set());
			// Clear selection after successful finalize
			setSelectedMOs(new Set());
			setSelectedMO(null);
			setSelectedQueueMOs(new Set());
			// Exit Edit Mode after successful finalize
			setShuffleMode(false);
			showToast('Schedule finalized successfully!', 'success');
		} catch (error) {
			// 409 from the backend means another planner already scheduled some of these
			// MOs. Surface the duplicates in a modal so the user can resolve them by hand —
			// the plan calls for zero auto-modification of the user's local edits (§5.10).
			if (error instanceof FinalizeConflictError) {
				setConflictModalState({ open: true, duplicates: error.duplicates });
				return;
			}
			const errorMessage = error instanceof Error ? error.message : 'Unknown error';
			showToast(`Failed to finalize schedule: ${errorMessage}`, 'error');
		}
	}, [scheduledMOs, machines, queueMOs, reprintRequiredMOs, finalizeScheduleMutation, showToast]);

	// Picking a step no longer runs immediately — it opens the set picker so the
	// planner can scope the run to one machine set (Task 2).
	const handleAutoSchedule = useCallback((mode: AutoScheduleMode) => {
		setPendingAutoStep(mode);
	}, []);

	// Fired from the set picker once a set is chosen.
	const runAutoScheduleForSet = useCallback(
		(setId: string) => {
			const mode = pendingAutoStep;
			if (!mode) return;
			const activeLocation = selectedLocations[0] ?? ScheduleFacilityCode.NFLD;
			setAutoScheduleModeInFlight(mode);
			autoScheduleMutation.mutate(
				{
					mode,
					location: activeLocation,
					setId,
				},
				{
					onSuccess: () => {
						const stepLabel = `Step ${mode.replace('step', '')}`;
						showToast(`Auto-schedule ${stepLabel} on set ${setId} completed`, 'success');
						setPendingAutoStep(null);
						setCanRollbackAutoSchedule(true);
					},
					onError: (err) => {
						const message = err instanceof Error ? err.message : 'Unknown error';
						const stepLabel = `Step ${mode.replace('step', '')}`;
						showToast(`Auto-schedule ${stepLabel} failed: ${message}`, 'error');
					},
					onSettled: () => {
						setAutoScheduleModeInFlight(null);
					},
				},
			);
		},
		[autoScheduleMutation, pendingAutoStep, selectedLocations, showToast],
	);

	const handleRollbackAutoSchedule = useCallback(() => {
		const activeLocation = selectedLocations[0] ?? ScheduleFacilityCode.NFLD;
		rollbackAutoScheduleMutation.mutate(
			{ location: activeLocation },
			{
				onSuccess: (data) => {
					if (data?.status === 'nothing_to_restore') {
						showToast('Nothing to undo', 'info');
						return;
					}
					showToast('Auto-schedule undone — schedule restored', 'success');
					setCanRollbackAutoSchedule(false);
				},
				onError: (err) => {
					const message = err instanceof Error ? err.message : 'Unknown error';
					showToast(`Undo failed: ${message}`, 'error');
				},
			},
		);
	}, [rollbackAutoScheduleMutation, selectedLocations, showToast]);

	// Multi-user "Sync Queue" — pull latest server queue and reconcile with local edits.
	// Per design (minimal version): refreshes the queue panel only; other planners' machine
	// views stay stale until Finalize (which has its own invalidate).
	//
	// Reconciliation formula (mirrors backend derive_shared_queue):
	//   new_queue = (server_queue MINUS MOs I've placed on my machines locally)
	//             UNION (MOs server still has on my machines but I've pushed back locally)
	const handleSyncQueue = useCallback(async () => {
		// Guard: don't sync mid-drag — the DOM might be holding a node that disappears.
		if (draggedItem || draggedMO || draggedQueueMO) {
			showToast('Cannot sync while dragging. Drop the MO first.', 'warning');
			return;
		}

		try {
			const { serverQueueRows, serverFinalRows } = await syncQueueMutation.mutateAsync();

			const myMachineIds = location ? getMyMachineIdList(location, machines.map((m) => m.id)) : [];

			const myCurrentMachineMos = new Set(
				scheduledMOs
					.filter((mo) => myMachineIds.includes(mo.machineId))
					.map((mo) => String(mo.originalMo ?? mo.id)),
			);

			const serverFinalMosOnMyMachines = new Set(
				serverFinalRows
					.filter((row) => myMachineIds.includes(row.machine_id))
					.map((row) => String(row.mo)),
			);

			// 1. Server's queue MOs the caller hasn't pulled onto a local machine
			const transformedServerQueue = transformUnscheduledMos(serverQueueRows);
			const newFromServer = transformedServerQueue.filter(
				(mo) => !myCurrentMachineMos.has(String(mo.originalMo ?? mo.id)),
			);

			// 2. Local "pushed back" MOs — server still has them on my machines,
			//    I removed them locally; keep them visible until my next Finalize.
			const serverQueueMoIds = new Set(newFromServer.map((m) => String(m.originalMo ?? m.id)));
			const pushedBack = queueMOs.filter((mo) => {
				const id = String(mo.originalMo ?? mo.id);
				return (
					!serverQueueMoIds.has(id) &&
					serverFinalMosOnMyMachines.has(id) &&
					!myCurrentMachineMos.has(id)
				);
			});

			setQueueMOs([...newFromServer, ...pushedBack]);
			showToast('Queue synced.', 'success');
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unknown error';
			showToast(`Sync failed: ${message}`, 'error');
		}
	}, [
		syncQueueMutation,
		draggedItem,
		draggedMO,
		draggedQueueMO,
		location,
		machines,
		scheduledMOs,
		queueMOs,
		getMyMachineIdList,
		showToast,
	]);

	const handleUndo = () => {
		const confirmed = window.confirm(
			'Reset all changes?\n\n' +
				'This will reset the edited schedule (df_schedule_edited.csv) to match the intermediate schedule (df_schedule_intermediate.csv) and reset unscheduled MOs to df_unscheduled_mo.csv. All unsaved modifications will be lost.',
		);

		if (!confirmed) {
			return;
		}

		resetScheduleMutation.mutate(undefined, {
			onSuccess: async (result) => {
				// Clear selection after successful reset
				setSelectedMOs(new Set());
				setSelectedMO(null);
				setSelectedQueueMOs(new Set());
				setOverriddenPrintedMOs(new Set());
				// Reset reloads the board from the backend, which is the only place printed
				// state is re-derived from scratch — clear the session reprint marks here so
				// they can't outlive the data they apply to (BUG-009).
				setReprintRequiredMOs(new Set());

				// Layer 3: drop all of this planner's outstanding claims since
				// Reset wipes their draft state. Best-effort.
				if (claims.enabled) {
					claims.releaseAll();
				}

				// Update scheduled MOs
				update(result.scheduledData);

				// Update unscheduled MOs
				if (result.unscheduledData && result.unscheduledData.length > 0) {
					const transformedUnscheduled = transformUnscheduledMos(result.unscheduledData);
					setQueueMOs(transformedUnscheduled);
				}

				// Invalidate the query cache to ensure fresh data is loaded
				await queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] });

				showToast('Schedule reset successfully', 'success');
			},
		});
	};

	// Memoize additional callbacks
	const handleToggleChangeover = useCallback(() => {
		setShowChangeoverDetails((prev) => !prev);
	}, []);

	const handleCloseChangeover = useCallback(() => {
		setShowChangeoverDetails(false);
	}, []);

	const handleToggleQueue = useCallback(() => {
		setShowQueue((prev) => !prev);
	}, []);

	const toggleGlobalLocation = useCallback((facility: ScheduleFacilityCode) => {
		setSelectedLocations([facility]);
	}, []);

	const handleExportUnscheduledCsv = useCallback(async () => {
		try {
			await exportUnscheduledMosMutation.mutateAsync();
			showToast('Unscheduled MOs exported successfully', 'success');
		} catch (_error) {
			showToast('Failed to export unscheduled MOs', 'error');
		}
	}, [exportUnscheduledMosMutation, showToast]);

	const handleOpenAbandonMOsDialog = useCallback(() => {
		if (selectedQueueMOs.size > 0) {
			setAbandonMOsDialogOpen(true);
		}
	}, [selectedQueueMOs]);

	const handleCloseAbandonMOsDialog = useCallback(() => {
		if (!abandonMosMutation.isPending) {
			setAbandonMOsDialogOpen(false);
		}
	}, [abandonMosMutation.isPending]);

	const handleConfirmAbandonMOs = useCallback(() => {
		const moIdsToAbandon = Array.from(selectedQueueMOs);
		if (moIdsToAbandon.length === 0) {
			setAbandonMOsDialogOpen(false);
			return;
		}

		abandonMosMutation.mutate(
			{
				selectedMoIds: moIdsToAbandon,
				queueMOs,
			},
			{
				onSuccess: (result) => {
					setQueueMOs(result.updatedQueueMOs);
					setSelectedQueueMOs(new Set());
					setLastSelectedQueueMOId(null);
					setAbandonMOsDialogOpen(false);
					showToast(`Abandoned ${moIdsToAbandon.length} MO${moIdsToAbandon.length !== 1 ? 's' : ''}`, 'success');
				},
				onError: (error) => {
					const errorMessage = error instanceof Error ? error.message : 'Unknown error';
					showToast(`Failed to abandon MO(s): ${errorMessage}`, 'error');
				},
			},
		);
	}, [selectedQueueMOs, abandonMosMutation, queueMOs, showToast]);

	const handleToggleShuffle = useCallback(async () => {
		if (shuffleMode) {
			setUnsavedChangesDialogOpen(true);
			return;
		}

		// Clear selection when entering edit mode
		setSelectedMOs(new Set());
		setSelectedMO(null);
		setSelectedQueueMOs(new Set());

		// Multi-user: drop any cached schedule + queue data so we re-fetch the latest
		// finalized state from artifacts. This ensures the caller starts editing from
		// what the other planner most recently finalized, not from a stale snapshot.
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_PREDICTION_RESULTS] }),
			queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] }),
		]);

		setShuffleMode(!shuffleMode);
	}, [shuffleMode, queryClient]);

	// Handle proceed from unsaved changes dialog - toggle shuffle mode.
	// Layer 3: exiting Edit Mode without saving/finalizing discards drafts; the
	// matching claims must also be released or the MOs would stay "taken" in the
	// backend until TTL (30 min) and disappear from both planners' queues.
	const handleProceedExit = useCallback(() => {
		setUnsavedChangesDialogOpen(false);
		// Clear selection when exiting edit mode
		setSelectedMOs(new Set());
		setSelectedMO(null);
		setSelectedQueueMOs(new Set());
		if (claims.enabled) {
			claims.releaseAll();
		}
		setShuffleMode(false);
	}, [claims]);

	// Handle cancel from unsaved changes dialog
	const handleCancelExit = useCallback(() => {
		setUnsavedChangesDialogOpen(false);
	}, []);

	const handleCloseMODetails = useCallback(() => {
		setSelectedMO(null);
	}, []);

	const handleDragStart = useCallback(
		(e: React.DragEvent, mo: QueueMO | ScheduledMO, isScheduled: boolean = false) => {
			if (isScheduled && (mo as ScheduledMO).locked) {
				e.preventDefault();
				return;
			}

			e.dataTransfer.setData('moId', mo.id);
			e.dataTransfer.setData('isScheduled', isScheduled ? 'true' : 'false');
			if (isScheduled) {
				const scheduledMO = mo as ScheduledMO;
				e.dataTransfer.setData('currentMachineId', scheduledMO.machineId);
				e.dataTransfer.effectAllowed = 'move';
				setOriginalMOs([...scheduledMOs]);

				// Set draggedItem for table highlighting
				const machineMOs = scheduledMOs
					.filter((m) => m.machineId === scheduledMO.machineId)
					.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
				const index = machineMOs.findIndex((m) => m.id === scheduledMO.id);
				setDraggedItem({ machineId: scheduledMO.machineId, index });

				const durationMs = scheduledMO.endTime.getTime() - scheduledMO.startTime.getTime();
				const updatedMOs = scheduledMOs
					.filter((m) => m.id !== mo.id)
					.map((m) => {
						if (m.machineId === scheduledMO.machineId && m.startTime >= scheduledMO.startTime) {
							const newStartTime = new Date(m.startTime.getTime() - durationMs);
							const newEndTime = new Date(m.endTime.getTime() - durationMs);
							return {
								...m,
								startTime: newStartTime,
								endTime: newEndTime,
							};
						}
						return m;
					});
				setScheduledMOs(updatedMOs);
				setDraggedMO(scheduledMO);
			} else {
				e.dataTransfer.effectAllowed = 'copy';
			}
		},
		[scheduledMOs],
	);

	const handleQueueDragStart = useCallback(
		(e: React.DragEvent, mo: QueueMO) => {
			if (!shuffleMode) {
				e.preventDefault();
				return;
			}
			handleDragStart(e, mo);
			setDraggedQueueMO(mo);
			setOriginalMOs([...scheduledMOs]);
		},
		[handleDragStart, shuffleMode, scheduledMOs],
	);

	// Clear queue drag state when drag is cancelled (e.g., dropped outside valid area)
	useEffect(() => {
		const handleDragEnd = () => {
			// Small delay to allow handleDrop to process first
			setTimeout(() => {
				setDraggedQueueMO((prev) => {
					if (prev) {
						// If still set, drag was cancelled
						setQueueDragPosition(null);
						return null;
					}
					return prev;
				});
			}, 100);
		};

		window.addEventListener('dragend', handleDragEnd);
		return () => {
			window.removeEventListener('dragend', handleDragEnd);
		};
	}, []);

	// Convert ScheduledMO to QueueMO - ensure all details match
	const convertScheduledToQueueMO = useCallback(
		(scheduledMO: ScheduledMO): QueueMO => {
			const machine = machineMap.get(scheduledMO.machineId);
			const machineConfig = machine?.config || 'M07';
			const location = machine?.facility || 'Northfield';

			const legacyId = scheduledMO.originalCsvRow?.legacy_id;

			return {
				id: scheduledMO.id, // Keep same ID
				sku: scheduledMO.sku, // Keep same SKU
				legacyId: legacyId, // Extract and preserve legacyId
				style: scheduledMO.style, // Keep same style
				color: scheduledMO.color, // Keep same color
				size: scheduledMO.size, // Keep same size
				quantity: scheduledMO.quantity, // Keep same quantity
				priority: scheduledMO.priority, // Keep same priority
				dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // Default 7 days from now
				estimatedDuration: scheduledMO.duration, // Keep same duration
				machineConfig: machineConfig,
				location: location,
				originalMo: scheduledMO.originalMo, // Preserve original mo
				originalProgram: scheduledMO.originalProgram, // Preserve original program
				originalLegacyId: legacyId, // Preserve original legacyId
				originalCsvRow: scheduledMO.originalCsvRow, // Preserve original CSV row to maintain batch and other fields
				// Note: originalProductFamily and originalRunTime are not in ScheduledMO, so they remain undefined
			};
		},
		[machineMap],
	);

	// Handle move to unscheduled from MO Details Panel - show dialog
	const handleMoveToUnscheduled = useCallback((mo: ScheduledMO) => {
		setMoToMove(mo);
		setMoveToUnscheduledDialogOpen(true);
	}, []);

	// Confirm move to unscheduled
	const handleConfirmMoveToUnscheduled = useCallback(() => {
		if (!moToMove) return;

		// Layer 3: drop the claim before we put the MO back into the shared queue, so
		// the other planner immediately sees it as available.
		if (claims.enabled) {
			claims.releaseClaim(moToMove.id);
		}

		// Convert to QueueMO
		const queueMO = convertScheduledToQueueMO(moToMove);

		// Add to queueMOs as the first element
		setQueueMOs((prev) => [queueMO, ...prev]);

		// Highlight the newly added MO
		setHighlightedQueueMOIds(new Set([queueMO.id]));

		// Remove highlight after 3 seconds with fade-out
		setTimeout(() => {
			setHighlightedQueueMOIds(new Set());
		}, 3000);

		// Remove from scheduledMOs and shift remaining MOs left
		const durationMs = moToMove.endTime.getTime() - moToMove.startTime.getTime();
		setScheduledMOs((prev) => {
			return prev
				.filter((m) => m.id !== moToMove.id)
				.map((m) => {
					// Shift MOs on the same machine that come after the removed MO
					if (m.machineId === moToMove.machineId && m.startTime >= moToMove.startTime) {
						const newStartTime = new Date(m.startTime.getTime() - durationMs);
						const newEndTime = new Date(m.endTime.getTime() - durationMs);
						return {
							...m,
							startTime: newStartTime,
							endTime: newEndTime,
						};
					}
					return m;
				});
		});

		// Close dialogs and details panel
		setMoveToUnscheduledDialogOpen(false);
		setMoToMove(null);
		setSelectedMO(null);
	}, [moToMove, convertScheduledToQueueMO, claims]);

	// Cancel move to unscheduled
	const handleCancelMoveToUnscheduled = useCallback(() => {
		setMoveToUnscheduledDialogOpen(false);
		setMoToMove(null);
	}, []);

	const isMOPrinted = useCallback(
		(mo: ScheduledMO): boolean => {
			if (overriddenPrintedMOs.has(mo.id)) return false;
			return Boolean(mo.printed);
		},
		[overriddenPrintedMOs],
	);

	// Multi-select handlers
	const handleMOClick = useCallback(
		(
			mo: ScheduledMO,
			event?: React.MouseEvent,
			options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
		) => {
			const orderedIds = options?.orderedVisibleIds || [];
			const isShiftRangeSelect = Boolean(options?.shiftKey && lastSelectedScheduledMOId && orderedIds.length > 0);

			if (isShiftRangeSelect && lastSelectedScheduledMOId) {
				setSelectedMOs((prev) => {
					const newSet = new Set(prev);
					const startIdx = orderedIds.indexOf(lastSelectedScheduledMOId);
					const endIdx = orderedIds.indexOf(mo.id);
					if (startIdx !== -1 && endIdx !== -1) {
						const from = Math.min(startIdx, endIdx);
						const to = Math.max(startIdx, endIdx);
						for (let i = from; i <= to; i += 1) {
							newSet.add(orderedIds[i]);
						}
					} else {
						newSet.add(mo.id);
					}
					return newSet;
				});
				setSelectedMO(null);
				setLastSelectedScheduledMOId(mo.id);
				return;
			}

			if (event && (event.ctrlKey || event.metaKey)) {
				// Ctrl/Cmd+Click: Toggle selection
				setSelectedMOs((prev) => {
					const newSet = new Set(prev);
					if (newSet.has(mo.id)) {
						newSet.delete(mo.id);
					} else {
						newSet.add(mo.id);
					}
					return newSet;
				});
				setSelectedMO(null); // Clear single selection when multi-selecting
				setLastSelectedScheduledMOId(mo.id);
				return;
			}

			// Regular click: Single selection
			setSelectedMO(mo);
			setSelectedMOs(new Set()); // Clear multi-selection
			setLastSelectedScheduledMOId(mo.id);
		},
		[lastSelectedScheduledMOId],
	);

	const handleMOCheckboxToggle = useCallback(
		(
			moId: string,
			checked: boolean,
			options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
		) => {
			const orderedIds = options?.orderedVisibleIds || [];
			const isShiftRangeSelect = Boolean(options?.shiftKey && lastSelectedScheduledMOId && orderedIds.length > 0);

			setSelectedMOs((prev) => {
				const newSet = new Set(prev);

				if (isShiftRangeSelect && lastSelectedScheduledMOId) {
					const startIdx = orderedIds.indexOf(lastSelectedScheduledMOId);
					const endIdx = orderedIds.indexOf(moId);
					if (startIdx !== -1 && endIdx !== -1) {
						const from = Math.min(startIdx, endIdx);
						const to = Math.max(startIdx, endIdx);
						for (let i = from; i <= to; i += 1) {
							if (checked) {
								newSet.add(orderedIds[i]);
							} else {
								newSet.delete(orderedIds[i]);
							}
						}
						return newSet;
					}
				}

				if (checked) {
					newSet.add(moId);
				} else {
					newSet.delete(moId);
				}
				return newSet;
			});
			setSelectedMO(null); // Clear single selection when multi-selecting
			setLastSelectedScheduledMOId(moId);
		},
		[lastSelectedScheduledMOId],
	);

	// Handle clearing all selected MOs
	const handleClearSelection = useCallback(() => {
		setSelectedMOs(new Set());
		setSelectedMO(null);
		setLastSelectedScheduledMOId(null);
	}, []);

	// Handle checkbox toggle for unscheduled MOs
	const handleQueueMOCheckboxToggle = useCallback(
		(
			moId: string,
			checked: boolean,
			options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
		) => {
			const orderedIds = options?.orderedVisibleIds || [];
			const isShiftRangeSelect = Boolean(options?.shiftKey && lastSelectedQueueMOId && orderedIds.length > 0);

			setSelectedQueueMOs((prev) => {
				const newSet = new Set(prev);

				if (isShiftRangeSelect && lastSelectedQueueMOId) {
					const startIdx = orderedIds.indexOf(lastSelectedQueueMOId);
					const endIdx = orderedIds.indexOf(moId);
					if (startIdx !== -1 && endIdx !== -1) {
						const from = Math.min(startIdx, endIdx);
						const to = Math.max(startIdx, endIdx);
						for (let i = from; i <= to; i += 1) {
							if (checked) {
								newSet.add(orderedIds[i]);
							} else {
								newSet.delete(orderedIds[i]);
							}
						}
						return newSet;
					}
				}

				// Ctrl/Cmd and regular click both support additive/removal toggle behavior.
				if (checked) {
					newSet.add(moId);
				} else {
					newSet.delete(moId);
				}
				return newSet;
			});

			setLastSelectedQueueMOId(moId);
		},
		[lastSelectedQueueMOId],
	);

	// Handle appending multiple unscheduled MOs to a machine
	const handleAppendQueueMOsToMachine = useCallback(
		(targetMachineId: string, force = false) => {
			if (selectedQueueMOs.size === 0) return;

			// Get selected queue MOs
			const mosToAppend = queueMOs.filter((mo) => selectedQueueMOs.has(mo.id));

			if (mosToAppend.length === 0) return;

			const targetMachine = machineMap.get(targetMachineId);
			if (!targetMachine) {
				alert(`Machine ${targetMachineId} not found`);
				return;
			}

			// Config-mismatch warning (Kari): if any selected MO's config differs
			// from the target machine, ask before committing. `force` is set by the
			// dialog's Proceed so the second call skips the check.
			if (!force) {
				const mismatched = mosToAppend.filter((mo) => isConfigMismatch(targetMachine.config, mo.machineConfig));
				if (mismatched.length > 0) {
					const moConfig = Array.from(
						new Set(mismatched.map((mo) => extractConfigPart(mo.machineConfig))),
					).join(', ');
					setConfigMismatchDialog({
						info: {
							machineId: targetMachineId,
							machineConfig: extractConfigPart(targetMachine.config),
							moConfig,
							moCount: mosToAppend.length,
						},
						onProceed: () => {
							setConfigMismatchDialog(null);
							handleAppendQueueMOsToMachine(targetMachineId, true);
						},
					});
					return;
				}
			}

			// Get target machine's existing MOs, sorted by start time
			const targetMachineMOs = scheduledMOs
				.filter((mo) => mo.machineId === targetMachineId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			// Calculate start time for appended MOs (at the end of existing MOs)
			let startTime: Date;
			if (targetMachineMOs.length > 0) {
				const lastMO = targetMachineMOs[targetMachineMOs.length - 1];
				startTime = new Date(lastMO.endTime.getTime() + 30 * 60 * 1000); // 30 min gap
			} else {
				// No existing MOs, use timeline start
				startTime = new Date(timelineStart);
				startTime.setHours(6, 0, 0, 0);
			}

			// Convert queue MOs to scheduled MOs and append sequentially
			const newScheduledMOs: ScheduledMO[] = [];
			let currentTime = new Date(startTime);

			for (const queueMO of mosToAppend) {
				const durationMs = queueMO.estimatedDuration * 60 * 60 * 1000; // Convert hours to milliseconds
				const endTime = new Date(currentTime.getTime() + durationMs);

				const { color: blockColor } = getEventTypeColorAndLabel(undefined, queueMO.sku);

				// Ensure originalCsvRow has legacy_id if QueueMO has it
				let originalCsvRow = queueMO.originalCsvRow ? { ...queueMO.originalCsvRow } : {};
				if (queueMO.legacyId || queueMO.originalLegacyId) {
					const legacyIdValue = queueMO.originalLegacyId || queueMO.legacyId;
					// Only set if it's a valid non-empty string (not "unknown" or empty)
					if (
						legacyIdValue &&
						String(legacyIdValue).trim() &&
						String(legacyIdValue).trim().toLowerCase() !== 'unknown'
					) {
						originalCsvRow.legacy_id = legacyIdValue;
						originalCsvRow['legacy_id'] = legacyIdValue;
					}
				}

				const scheduledMO: ScheduledMO = {
					id: queueMO.id,
					machineId: targetMachineId,
					sku: queueMO.sku,
					style: queueMO.style,
					color: queueMO.color,
					size: queueMO.size,
					quantity: queueMO.quantity,
					priority: queueMO.priority,
					startTime: new Date(currentTime),
					endTime: endTime,
					duration: queueMO.estimatedDuration,
					locked: false,
					blockColor: blockColor,
					event_type: undefined,
					originalMo: queueMO.originalMo,
					originalProgram: queueMO.originalProgram,
					originalCsvRow: originalCsvRow, // Preserve original CSV row with legacy_id if available
					printed: false,
				};

				newScheduledMOs.push(scheduledMO);
				currentTime = new Date(endTime);
			}

			// Add new scheduled MOs to existing ones
			const updatedScheduledMOs = [...scheduledMOs, ...newScheduledMOs].sort((a, b) => {
				if (a.machineId !== b.machineId) {
					return a.machineId.localeCompare(b.machineId);
				}
				return a.startTime.getTime() - b.startTime.getTime();
			});

			// Remove appended MOs from queue
			const updatedQueueMOs = queueMOs.filter((mo) => !selectedQueueMOs.has(mo.id));

			setScheduledMOs(updatedScheduledMOs);
			setQueueMOs(updatedQueueMOs);
			setSelectedQueueMOs(new Set()); // Clear selection

			// Layer 3: optimistic placement above; now fire the atomic claims in one
			// batch — same protection the drag-drop path has (see handleQueueMODrop).
			// Any MO the other planner grabbed first is rolled back to the queue.
			if (claims.enabled) {
				claims
					.batchAcquire(newScheduledMOs.map((mo) => ({ mo_id: mo.id, machine_id: targetMachineId })))
					.then(({ conflicts }) => {
						if (conflicts.length === 0) return;
						const conflictedIds = new Set(conflicts.map((c) => c.mo_id));
						setScheduledMOs((prev) => prev.filter((m) => !conflictedIds.has(m.id)));
						setQueueMOs((prev) => {
							const returning = mosToAppend.filter(
								(mo) => conflictedIds.has(mo.id) && !prev.some((m) => m.id === mo.id),
							);
							return [...returning, ...prev];
						});
						const first = conflicts[0];
						const others = conflicts.length - 1;
						showToast(
							`${first.claimed_by} just scheduled MO ${first.mo_id}${others > 0 ? ` (+${others} more)` : ''} — returned to your queue.`,
							'warning',
						);
					});
			}

			showToast(
				`Appended ${mosToAppend.length} MO${mosToAppend.length !== 1 ? 's' : ''} to ${targetMachineId}`,
				'success',
			);
		},
		[selectedQueueMOs, queueMOs, scheduledMOs, machineMap, timelineStart, showToast, claims],
	);

	// Handle moving multiple scheduled MOs to unscheduled
	const handleMoveMultipleMOsToUnscheduled = useCallback(() => {
		if (selectedMOs.size === 0) return;

		// Get selected MOs
		const mosToMove = scheduledMOs.filter((mo) => selectedMOs.has(mo.id));

		if (mosToMove.length === 0) return;

		// Layer 3: release claims on all moved MOs in a single batch call.
		if (claims.enabled) {
			claims.batchRelease(mosToMove.map((mo) => mo.id));
		}

		// Convert all selected MOs to QueueMOs
		const queueMOsToAdd = mosToMove.map((mo) => convertScheduledToQueueMO(mo));

		// Add to queueMOs as the first elements (most recent at top)
		setQueueMOs((prev) => [...queueMOsToAdd, ...prev]);

		// Highlight all newly added MOs
		if (queueMOsToAdd.length > 0) {
			const highlightedIds = new Set(queueMOsToAdd.map((mo) => mo.id));
			setHighlightedQueueMOIds(highlightedIds);
			// Remove highlight after 3 seconds
			setTimeout(() => {
				setHighlightedQueueMOIds(new Set());
			}, 3000);
		}

		// Group MOs by machine for efficient processing
		const mosByMachine = new Map<string, ScheduledMO[]>();
		for (const mo of mosToMove) {
			if (!mosByMachine.has(mo.machineId)) {
				mosByMachine.set(mo.machineId, []);
			}
			mosByMachine.get(mo.machineId)!.push(mo);
		}

		// Remove from scheduledMOs and shift remaining MOs left for each machine
		setScheduledMOs((prev) => {
			// First, remove all selected MOs
			let updated = prev.filter((mo) => !selectedMOs.has(mo.id));

			// Process each machine separately to shift remaining MOs
			for (const machineId of mosByMachine.keys()) {
				// Get remaining MOs on this machine, sorted by start time
				const remainingMOs = updated
					.filter((mo) => mo.machineId === machineId)
					.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

				// Shift remaining MOs to fill gaps
				if (remainingMOs.length > 0) {
					// Find the earliest start time among remaining MOs (preserve original timing)
					const earliestStartTime = remainingMOs[0].startTime;

					// Pack MOs tightly starting from the earliest start time
					let currentTime = new Date(earliestStartTime);

					// Update MOs for this machine - process in order
					for (let i = 0; i < remainingMOs.length; i++) {
						const mo = remainingMOs[i];
						const duration = mo.endTime.getTime() - mo.startTime.getTime();
						const newStartTime =
							i === 0
								? new Date(earliestStartTime) // First MO keeps original start time
								: new Date(currentTime); // Subsequent MOs packed tightly
						const newEndTime = new Date(newStartTime.getTime() + duration);

						// Update currentTime for next iteration
						currentTime = newEndTime;

						// Update the MO in the array
						updated = updated.map((m) => {
							if (m.id === mo.id) {
								return {
									...m,
									startTime: newStartTime,
									endTime: newEndTime,
								};
							}
							return m;
						});
					}
				}
			}

			return updated;
		});

		// Clear selection
		setSelectedMOs(new Set());
		setSelectedMO(null);

		showToast(`Moved ${mosToMove.length} MO${mosToMove.length !== 1 ? 's' : ''} to unscheduled`, 'success');
	}, [selectedMOs, scheduledMOs, convertScheduledToQueueMO, showToast, claims]);

	const executeMoveMOsToMachine = useCallback(
		(targetMachineId: string) => {
			if (selectedMOs.size === 0) return;

			// Get all selected MOs
			const mosToMove = scheduledMOs.filter((mo) => selectedMOs.has(mo.id));

			// Get target machine MOs, sorted by start time
			const targetMachineMOs = scheduledMOs
				.filter((mo) => mo.machineId === targetMachineId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			// Create a set of MO IDs that already exist in the target machine
			const existingMOIdsInTarget = new Set(targetMachineMOs.map((mo) => mo.id));

			// Filter out MOs that are already in the target machine
			const mosToMoveFiltered = mosToMove.filter((mo) => !existingMOIdsInTarget.has(mo.id));
			const skippedMOs = mosToMove.filter((mo) => existingMOIdsInTarget.has(mo.id));

			// If all MOs are duplicates, show message and return early
			if (mosToMoveFiltered.length === 0) {
				setSelectedMOs(new Set()); // Clear selection
				setSelectedMO(null);
				showToast(
					`All selected MO${mosToMove.length !== 1 ? 's' : '(s)'} are already in ${targetMachineId}. No changes made.`,
					'info',
				);
				return;
			}

			// Calculate start time for moved MOs (at the end of existing MOs)
			let startTime: Date;
			if (targetMachineMOs.length > 0) {
				const lastMO = targetMachineMOs[targetMachineMOs.length - 1];
				startTime = new Date(lastMO.endTime.getTime() + 30 * 60 * 1000); // 30 min gap
			} else {
				// No existing MOs, use timeline start or first MO's start time
				startTime =
					mosToMoveFiltered.length > 0 ? new Date(mosToMoveFiltered[0].startTime) : new Date(timelineStart);
			}

			// Create updated MOs
			const updatedMOs: ScheduledMO[] = [];
			let currentTime = new Date(startTime);

			// Add moved MOs to target machine. mosToMoveFiltered excludes MOs already on the
			// target, so every move here is cross-machine → the printed ticket is invalidated
			// (BUG-009). Collect the MO NUMBERS of the printed ones; the badge is flipped across
			// all of each MO's segments once the array is assembled (a split MO shares a ticket).
			const invalidatedMoKeys = new Set<string>();
			for (const mo of mosToMoveFiltered) {
				const duration = mo.endTime.getTime() - mo.startTime.getTime();
				if (Boolean(mo.printed)) {
					invalidatedMoKeys.add(normalizeMoKey(mo.originalMo));
				}
				updatedMOs.push({
					...mo,
					machineId: targetMachineId,
					startTime: new Date(currentTime),
					endTime: new Date(currentTime.getTime() + duration),
				});
				currentTime = new Date(currentTime.getTime() + duration);
			}

			// Remove moved MOs from source machines and update remaining MOs
			// Only consider MOs that were actually moved (not skipped)
			const movedMOIds = new Set(mosToMoveFiltered.map((mo) => mo.id));
			const sourceMachines = new Set(mosToMoveFiltered.map((mo) => mo.machineId));
			const otherMOs = scheduledMOs.filter((mo) => !movedMOIds.has(mo.id));

			// For each source machine, shift remaining MOs to fill gaps
			for (const sourceMachineId of sourceMachines) {
				const sourceMOs = otherMOs
					.filter((mo) => mo.machineId === sourceMachineId)
					.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

				// Pack MOs tightly starting from the first MO's original start time
				if (sourceMOs.length > 0) {
					const firstMOOriginalStartTime = sourceMOs[0].startTime;
					let packTime = new Date(firstMOOriginalStartTime);

					for (const mo of sourceMOs) {
						const duration = mo.endTime.getTime() - mo.startTime.getTime();
						updatedMOs.push({
							...mo,
							startTime: new Date(packTime),
							endTime: new Date(packTime.getTime() + duration),
						});
						packTime = new Date(packTime.getTime() + duration);
					}
				}
			}

			// Add all other MOs (from machines not involved in the move)
			const unaffectedMOs = scheduledMOs.filter(
				(mo) => !movedMOIds.has(mo.id) && !sourceMachines.has(mo.machineId),
			);
			updatedMOs.push(...unaffectedMOs);

			// Flip printed off across every segment of each invalidated MO (BUG-009), then record
			// the MO numbers so the flip survives the mo_status sync and persists on finalize.
			const committedMOs = clearPrintedForMos(updatedMOs, invalidatedMoKeys);

			setScheduledMOs(committedMOs);
			if (invalidatedMoKeys.size > 0) {
				setReprintRequiredMOs((prev) => {
					const next = new Set(prev);
					invalidatedMoKeys.forEach((k) => next.add(k));
					return next;
				});
			}
			setSelectedMOs(new Set()); // Clear selection
			setSelectedMO(null);

			// Build success message with details about moved and skipped MOs
			let message = `Moved ${mosToMoveFiltered.length} MO${mosToMoveFiltered.length !== 1 ? 's' : ''} to ${targetMachineId}`;
			if (skippedMOs.length > 0) {
				message += `. Skipped ${skippedMOs.length} MO${skippedMOs.length !== 1 ? 's' : ''} already in ${targetMachineId}`;
			}
			showToast(message, 'success');
		},
		[selectedMOs, scheduledMOs, timelineStart, showToast],
	);

	// Public bulk-move handler — gates the execution behind a printed-MO confirmation when any
	// of the selected MOs are printed (and not already overridden). Otherwise runs immediately.
	const handleMoveMOsToMachine = useCallback(
		(targetMachineId: string) => {
			if (selectedMOs.size === 0) return;
			const selected = scheduledMOs.filter((mo) => selectedMOs.has(mo.id));
			const printed = selected.filter((mo) => isMOPrinted(mo));
			if (printed.length > 0) {
				setPendingBulkPrintedMove({ printedMOs: printed, targetMachineId });
				return;
			}
			executeMoveMOsToMachine(targetMachineId);
		},
		[selectedMOs, scheduledMOs, isMOPrinted, executeMoveMOsToMachine],
	);

	const handleConfirmBulkPrintedMove = useCallback(() => {
		if (!pendingBulkPrintedMove) return;
		setOverriddenPrintedMOs((prev) => {
			const next = new Set(prev);
			pendingBulkPrintedMove.printedMOs.forEach((mo) => next.add(mo.id));
			return next;
		});
		const target = pendingBulkPrintedMove.targetMachineId;
		setPendingBulkPrintedMove(null);
		executeMoveMOsToMachine(target);
	}, [pendingBulkPrintedMove, executeMoveMOsToMachine]);

	const handleCancelBulkPrintedMove = useCallback(() => {
		setPendingBulkPrintedMove(null);
	}, []);

	// New DragDropContext handlers for scheduled MOs (similar to FactoryRescheduleV2) - memoized
	const onDragStart = useCallback(
		(result: DragStart) => {
			// Prevent drag if multiple MOs are selected
			if (selectedMOs.size > 0) {
				return;
			}

			const { source, draggableId } = result;

			// Get all MOs for the source machine, sorted by start time
			const machineMOs = scheduledMOs
				.filter((mo) => mo.machineId === source.droppableId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			// Find the dragged MO by ID
			const draggedSchedule = machineMOs.find((mo) => mo.id === draggableId);

			if (!draggedSchedule || draggedSchedule.locked) {
				return;
			}

			// Find the index in the sorted array
			const index = machineMOs.findIndex((mo) => mo.id === draggableId);

			// NOTE: printed-MO warning fires AFTER the drop in onDragEnd, not at drag start.
			// Saving originalMOs here lets onDragEnd roll back if the user cancels the dialog.

			// Allow the drag to start
			setDraggedItem({
				machineId: source.droppableId,
				index: index,
			});
			setOriginalMOs([...scheduledMOs]);
			setDraggedMO(draggedSchedule);
			setDragDestination(null);
		},
		[scheduledMOs, selectedMOs],
	);

	// Track drag destination for visual preview - memoized
	const onDragUpdate = useCallback((update: DragUpdate) => {
		const { destination } = update;
		if (destination) {
			setDragDestination({
				droppableId: destination.droppableId,
				index: destination.index,
			});
		} else {
			setDragDestination(null);
		}
	}, []);

	// Post-drop confirmation state — set in onDragEnd when a printed MO was just moved to a
	// different slot. The move has already been committed to scheduledMOs; `originalMOs` is
	// retained so Cancel can roll back.
	const [pendingPrintedReschedule, setPendingPrintedReschedule] = useState<{
		mo: ScheduledMO;
		sourceMachineId: string;
		sourceStartTime: Date;
		targetMachineId: string;
		targetStartTime: Date;
	} | null>(null);

	const handleConfirmPrintedReschedule = useCallback(() => {
		if (!pendingPrintedReschedule) return;
		setOverriddenPrintedMOs((prev) => {
			const next = new Set(prev);
			next.add(pendingPrintedReschedule.mo.id);
			return next;
		});
		setPendingPrintedReschedule(null);
		setOriginalMOs([]);
	}, [pendingPrintedReschedule]);

	const handleCancelPrintedReschedule = useCallback(() => {
		if (originalMOs.length > 0) {
			setScheduledMOs([...originalMOs]);
		}
		// The move is rolled back, so the ticket is still valid — undo the reprint mark added
		// optimistically in onDragEnd (BUG-009). Keyed by MO number, matching reprintRequiredMOs.
		if (pendingPrintedReschedule) {
			const rolledBackKey = normalizeMoKey(pendingPrintedReschedule.mo.originalMo);
			setReprintRequiredMOs((prev) => {
				if (!prev.has(rolledBackKey)) return prev;
				const next = new Set(prev);
				next.delete(rolledBackKey);
				return next;
			});
		}
		setOriginalMOs([]);
		setPendingPrintedReschedule(null);
	}, [originalMOs, pendingPrintedReschedule]);

	const onDragEnd = useCallback(
		(result: DropResult) => {
			const { source, destination } = result;

			setDraggedItem(null);
			setDragDestination(null);

			if (!destination) {
				if (originalMOs.length > 0) {
					setScheduledMOs([...originalMOs]);
				}
				setDraggedMO(null);
				setOriginalMOs([]);
				return;
			}

			// Multi-user gating: reject reorders if either endpoint is outside the caller's machine
			// set. droppableId on the source/destination is the machine id (see GanttChart Droppable).
			if (!canEditMachineInSite(source.droppableId) || !canEditMachineInSite(destination.droppableId)) {
				if (originalMOs.length > 0) {
					setScheduledMOs([...originalMOs]);
				}
				setDraggedMO(null);
				setOriginalMOs([]);
				showToast(
					`Cannot move MOs across planner boundaries. Edit only your own machines.`,
					'warning',
				);
				return;
			}

			// Get the dragged MO - use sorted arrays to match the index
			const sourceMachineMOs = scheduledMOs
				.filter((mo) => mo.machineId === source.droppableId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
			const draggedMO = sourceMachineMOs[source.index];

			if (!draggedMO || draggedMO.locked) {
				if (originalMOs.length > 0) {
					setScheduledMOs([...originalMOs]);
				}
				setDraggedMO(null);
				setOriginalMOs([]);
				return;
			}

			// Verify dragged MO belongs to source machine
			if (draggedMO.machineId !== source.droppableId) {
				if (originalMOs.length > 0) {
					setScheduledMOs([...originalMOs]);
				}
				setDraggedMO(null);
				setOriginalMOs([]);
				return;
			}

			if (source.droppableId === destination.droppableId && source.index === destination.index) {
				if (originalMOs.length > 0) {
					setScheduledMOs([...originalMOs]);
				}
				setDraggedMO(null);
				setOriginalMOs([]);
				return;
			}

			// Calculate the duration of the dragged MO
			const draggedDuration = draggedMO.endTime.getTime() - draggedMO.startTime.getTime();

			// Get destination machine MOs, sorted by start time
			const destMachineMOs = scheduledMOs
				.filter((mo) => mo.machineId === destination.droppableId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			// BUG-005: @hello-pangea/dnd's destination.index is unreliable for our absolutely-
			// positioned timeline blocks (it reads flow geometry), which made dropped MOs jump to
			// the start of the machine. Recover the real insert position from WHERE the user
			// dropped: the count of this machine's MOs that start before the drop time. This array
			// includes the dragged MO on a same-machine move (matching dnd's index-among-items
			// semantics the reorder code below expects). Falls back to dnd's index if unavailable.
			const dropTime = dropTimeResolverRef.current
				? dropTimeResolverRef.current(destination.droppableId, draggedMO.id)
				: null;
			const effectiveDestIndex =
				dropTime != null
					? destMachineMOs.filter((mo) => mo.startTime.getTime() < dropTime).length
					: destination.index;

			// Process destination machine:
			// 1. Keep all MOs before effectiveDestIndex unchanged
			// 2. Insert dragged MO at effectiveDestIndex
			// 3. Shift all MOs from effectiveDestIndex onwards to the right by draggedDuration
			const updatedDestMOs: ScheduledMO[] = [];

			// Add all MOs before the insertion point (unchanged)
			for (let i = 0; i < effectiveDestIndex && i < destMachineMOs.length; i++) {
				updatedDestMOs.push({ ...destMachineMOs[i] });
			}

			// Determine the start time for the inserted MO
			let insertStartTime: Date;
			if (effectiveDestIndex === 0) {
				// Inserting at the beginning - use the earliest start time from destination machine or source MO's start time
				insertStartTime =
					destMachineMOs.length > 0 ? new Date(destMachineMOs[0].startTime) : new Date(draggedMO.startTime);
			} else if (effectiveDestIndex < destMachineMOs.length) {
				// Inserting before an existing MO - use that MO's start time
				insertStartTime = new Date(destMachineMOs[effectiveDestIndex].startTime);
			} else {
				// Inserting at the end - use the last MO's end time
				const lastMO = destMachineMOs[destMachineMOs.length - 1];
				insertStartTime = new Date(lastMO.endTime.getTime() + 30 * 60 * 1000); // 30 min gap
			}

			// A move to a different machine invalidates the printed ticket (BUG-009); a move
			// within the same machine leaves is_printed untouched. The actual printed flip is
			// applied uniformly across all of the MO's segments after the new array is built.
			const isCrossMachineMove = source.droppableId !== destination.droppableId;

			// Create the inserted MO with updated machineId if different
			const insertedMO: ScheduledMO = {
				...draggedMO,
				machineId: destination.droppableId,
				startTime: insertStartTime,
				endTime: new Date(insertStartTime.getTime() + draggedDuration),
			};
			updatedDestMOs.push(insertedMO);

			// Shift all MOs from effectiveDestIndex onwards to the right by draggedDuration
			for (let i = effectiveDestIndex; i < destMachineMOs.length; i++) {
				const mo = destMachineMOs[i];
				updatedDestMOs.push({
					...mo,
					startTime: new Date(mo.startTime.getTime() + draggedDuration),
					endTime: new Date(mo.endTime.getTime() + draggedDuration),
				});
			}

			// Process source machine (if different from destination):
			// 1. Remove the dragged MO
			// 2. Shift all MOs after source.index to the left by draggedDuration
			let updatedSourceMOs: ScheduledMO[] = [];

			if (source.droppableId !== destination.droppableId) {
				// Add all MOs before the removed index (unchanged)
				for (let i = 0; i < source.index; i++) {
					updatedSourceMOs.push({ ...sourceMachineMOs[i] });
				}

				// Shift all MOs after source.index to the left by draggedDuration
				for (let i = source.index + 1; i < sourceMachineMOs.length; i++) {
					const mo = sourceMachineMOs[i];
					updatedSourceMOs.push({
						...mo,
						startTime: new Date(mo.startTime.getTime() - draggedDuration),
						endTime: new Date(mo.endTime.getTime() - draggedDuration),
					});
				}
			} else {
				// Same machine: handle reordering within the same machine
				// Strategy: Remove dragged MO, insert at destination, then pack all MOs tightly
				// Preserve the first MO's start time (don't move it to beginning of month)

				// Step 1: Remove the dragged MO and create array without it
				const moListWithoutDragged: ScheduledMO[] = [];
				for (let i = 0; i < sourceMachineMOs.length; i++) {
					if (i !== source.index) {
						moListWithoutDragged.push(sourceMachineMOs[i]);
					}
				}

				// Step 2: Insert dragged MO at the resolved destination index (adjusted for removal)
				const adjustedDestIndex =
					source.index < effectiveDestIndex ? effectiveDestIndex - 1 : effectiveDestIndex;
				const moListWithInserted: ScheduledMO[] = [...moListWithoutDragged];
				moListWithInserted.splice(adjustedDestIndex, 0, draggedMO);

				// Step 3: Pack all MOs tightly starting from the first MO's original start time
				// Preserve the first MO's start time (index 0 in original array)
				const firstMOOriginalStartTime = sourceMachineMOs[0].startTime;
				let currentTime = new Date(firstMOOriginalStartTime);

				updatedSourceMOs = moListWithInserted.map((mo, index) => {
					// For the first MO, preserve its original start time
					if (index === 0) {
						const duration = mo.endTime.getTime() - mo.startTime.getTime();
						currentTime = new Date(firstMOOriginalStartTime.getTime() + duration);
						return {
							...mo,
							startTime: new Date(firstMOOriginalStartTime),
							endTime: new Date(firstMOOriginalStartTime.getTime() + duration),
						};
					} else {
						// For all other MOs, pack them tightly (no gaps)
						const duration = mo.endTime.getTime() - mo.startTime.getTime();
						const newStartTime = new Date(currentTime);
						const newEndTime = new Date(currentTime.getTime() + duration);
						currentTime = new Date(newEndTime);
						return {
							...mo,
							startTime: newStartTime,
							endTime: newEndTime,
						};
					}
				});
			}

			// Combine all MOs
			const otherMOs = scheduledMOs.filter(
				(mo) => mo.machineId !== source.droppableId && mo.machineId !== destination.droppableId,
			);

			const newScheduledMOs = [
				...otherMOs,
				...(source.droppableId === destination.droppableId
					? updatedSourceMOs
					: [...updatedSourceMOs, ...updatedDestMOs]),
			];

			// A printed MO moved to a different machine needs reprinting (BUG-009). The MO may be
			// split into several Gantt segments that share one originalMo and one physical ticket,
			// so flip the printed flag across ALL of its segments — not just the dragged one.
			// Same-machine moves leave the ticket valid. Record the MO NUMBER so the badge stays
			// off through the mo_status sync and the flip persists on finalize; if the user cancels
			// the printed reschedule dialog below, handleCancelPrintedReschedule removes it again.
			const draggedMoKey = normalizeMoKey(draggedMO.originalMo);
			const invalidatesTicket = isCrossMachineMove && Boolean(draggedMO.printed);
			const committedMOs = invalidatesTicket
				? clearPrintedForMos(newScheduledMOs, new Set([draggedMoKey]))
				: newScheduledMOs;

			setScheduledMOs(committedMOs);
			setDraggedMO(null);

			if (invalidatesTicket) {
				setReprintRequiredMOs((prev) => {
					const next = new Set(prev);
					next.add(draggedMoKey);
					return next;
				});
			}

			// Printed-MO warning: if the dragged MO was printed (and not already overridden),
			// surface the dialog NOW that the user has chosen a destination. The move has been
			// committed; Cancel will roll back via the originalMOs snapshot we still hold.
			if (isMOPrinted(draggedMO)) {
				const movedMo = newScheduledMOs.find(
					(mo) => mo.id === draggedMO.id && mo.machineId === destination.droppableId,
				);
				setPendingPrintedReschedule({
					mo: draggedMO,
					sourceMachineId: source.droppableId,
					sourceStartTime: draggedMO.startTime,
					targetMachineId: destination.droppableId,
					targetStartTime: movedMo ? movedMo.startTime : draggedMO.startTime,
				});
				// Keep originalMOs in place so Cancel can roll back.
				return;
			}

			setOriginalMOs([]);
		},
		[scheduledMOs, machines, originalMOs, canEditMachineInSite, showToast, isMOPrinted],
	);

	// Get filtered scheduled MOs for the table (same as visibleMOs, sorted by machine and start time)
	const getFilteredScheduledMOs = useMemo(() => {
		return visibleMOs
			.filter((item) => item.matchesFilter !== false)
			.map((item) => item.mo)
			.sort((a, b) => {
				if (a.machineId !== b.machineId) {
					return a.machineId.localeCompare(b.machineId);
				}
				return a.startTime.getTime() - b.startTime.getTime();
			});
	}, [visibleMOs]);

	// Commits a single queue MO onto a machine at dropDate. Extracted from
	// handleDrop so the config-mismatch warning (Kari) can defer it: the dialog's
	// Proceed re-runs exactly this with the same inputs.
	const commitQueueDrop = useCallback(
		(queueMO: QueueMO, targetMachineId: string, dropDate: Date) => {
			const targetMachineMOs = scheduledMOs
				.filter((mo) => mo.machineId === targetMachineId)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			const newMODuration = queueMO.estimatedDuration * 60 * 60 * 1000; // Convert hours to milliseconds

			// Find the MO that should come before the new one:
			// 1. MOs that end before or at dropDate
			// 2. MOs that contain dropDate (startTime <= dropDate && endTime > dropDate)
			const previousMO = targetMachineMOs
				.filter((mo) => mo.endTime <= dropDate || (mo.startTime <= dropDate && mo.endTime > dropDate))
				.sort((a, b) => b.endTime.getTime() - a.endTime.getTime())[0];

			// Place the new MO after the previous one, or at dropDate if no previous MO
			let startTime: Date;
			let endTime: Date;
			if (previousMO) {
				// Always place after the previous MO's end time
				startTime = new Date(previousMO.endTime);
			} else {
				startTime = new Date(dropDate);
				startTime.setHours(6, 0, 0, 0);
			}

			endTime = new Date(startTime.getTime() + newMODuration);

			// Find all MOs that would overlap with the new MO (any MO that starts before newMO.endTime and ends after newMO.startTime)
			// Exclude the previousMO from overlapping check since we're placing after it
			const overlappingMOs = targetMachineMOs.filter((mo) => {
				if (previousMO && mo.id === previousMO.id) {
					return false; // Don't count the previous MO as overlapping
				}
				return mo.startTime < endTime && mo.endTime > startTime;
			});

			// Shift all overlapping MOs to the right
			let updatedMOs = [...scheduledMOs];
			if (overlappingMOs.length > 0) {
				// Find the earliest start time of overlapping MOs
				const earliestOverlapStart = overlappingMOs.reduce((earliest, mo) => {
					return mo.startTime < earliest ? mo.startTime : earliest;
				}, overlappingMOs[0].startTime);

				// Calculate shift amount: how much we need to shift to place new MO before the overlapping ones
				const shiftAmount = endTime.getTime() - earliestOverlapStart.getTime();

				// Shift all MOs that start at or after the earliest overlap start time
				updatedMOs = updatedMOs.map((mo) => {
					if (mo.machineId === targetMachineId && mo.startTime >= earliestOverlapStart) {
						const newStart = new Date(mo.startTime.getTime() + shiftAmount);
						const duration = mo.endTime.getTime() - mo.startTime.getTime();
						return {
							...mo,
							startTime: newStart,
							endTime: new Date(newStart.getTime() + duration),
						};
					}
					return mo;
				});
			}

			const { color: blockColor } = getEventTypeColorAndLabel(undefined, queueMO.sku);
			// Preserve legacy_id and original CSV payload when dragging from unscheduled to Gantt.
			let originalCsvRow = queueMO.originalCsvRow ? { ...queueMO.originalCsvRow } : {};
			if (queueMO.legacyId || queueMO.originalLegacyId) {
				const legacyIdValue = queueMO.originalLegacyId || queueMO.legacyId;
				if (
					legacyIdValue &&
					String(legacyIdValue).trim() &&
					String(legacyIdValue).trim().toLowerCase() !== 'unknown'
				) {
					originalCsvRow.legacy_id = legacyIdValue;
					originalCsvRow['legacy_id'] = legacyIdValue;
				}
			}

			const scheduledMO: ScheduledMO = {
				id: queueMO.id,
				machineId: targetMachineId,
				sku: queueMO.sku,
				style: queueMO.style,
				color: queueMO.color,
				size: queueMO.size,
				quantity: queueMO.quantity,
				priority: queueMO.priority,
				startTime: startTime,
				endTime: endTime,
				duration: queueMO.estimatedDuration,
				locked: false,
				blockColor: blockColor,
				event_type: undefined,
				originalMo: queueMO.originalMo,
				originalProgram: queueMO.originalProgram,
				originalCsvRow: originalCsvRow,
				printed: false,
			};

			// Add the new MO and sort
			updatedMOs.push(scheduledMO);
			updatedMOs.sort((a, b) => {
				if (a.machineId !== b.machineId) {
					return a.machineId.localeCompare(b.machineId);
				}
				return a.startTime.getTime() - b.startTime.getTime();
			});

			setScheduledMOs(updatedMOs);
			setQueueMOs((prev) => prev.filter((mo) => mo.id !== queueMO.id));
			setDraggedQueueMO(null);
			setQueueDragPosition(null);

			// Layer 3: optimistic placement above; now fire the atomic claim. If the
			// other planner already grabbed this MO, roll back the placement. Lives
			// here (not in handleDrop) so the config-mismatch dialog's Proceed path
			// is claimed too.
			if (claims.enabled) {
				const moId = queueMO.id;
				claims.acquireClaim(moId, targetMachineId).then((result) => {
					if (!result.ok) {
						// Rollback: remove the optimistic block, put the MO back in the queue.
						setScheduledMOs((prev) => prev.filter((m) => m.id !== moId));
						setQueueMOs((prev) => (prev.some((m) => m.id === moId) ? prev : [queueMO, ...prev]));
						showToast(
							`${result.conflict.claimed_by} just scheduled MO ${moId} on ${result.conflict.machine_id} — your queue is refreshing.`,
							'warning',
						);
					}
				});
			}
		},
		[scheduledMOs, claims, showToast],
	);

	const handleDrop = useCallback(
		(e: React.DragEvent, targetMachineId: string, timelineContainer?: HTMLDivElement) => {
			e.preventDefault();
			e.stopPropagation();

			// Clear queue drag state
			setQueueDragPosition(null);

			// Multi-user gating: reject drops on machines the current planner cannot edit.
			if (!canEditMachineInSite(targetMachineId)) {
				showToast(
					`You don't manage machine ${targetMachineId}. Switch planner or ask the other planner to edit it.`,
					'warning',
				);
				return;
			}

			const moId = e.dataTransfer.getData('moId');
			const isScheduled = e.dataTransfer.getData('isScheduled') === 'true';

			let dropDate: Date;
			if (timelineContainer) {
				const rect = timelineContainer.getBoundingClientRect();
				const x = e.clientX - rect.left;

				// Calculate effective column width based on view mode
				let effectiveColumnWidth: number;
				if (viewMode === 'hourly' && hourRange.length > 0) {
					// For hourly view, calculate width per hour
					const containerWidth = rect.width;
					effectiveColumnWidth = Math.max(50, containerWidth / hourRange.length);
				} else if (viewMode === 'day') {
					// For day view, calculate width per day
					const containerWidth = rect.width;
					effectiveColumnWidth = Math.max(200, containerWidth / dateRange.length);
				} else {
					// For month view, use dayColumnWidth
					effectiveColumnWidth = dayColumnWidth;
				}

				if (viewMode === 'hourly' && hourRange.length > 0) {
					// Calculate which hour column and position within that hour
					const hourIndex = Math.floor(x / effectiveColumnWidth);
					const hourIndexClamped = Math.max(0, Math.min(hourIndex, hourRange.length - 1));
					const targetHour = hourRange[hourIndexClamped];
					dropDate = new Date(targetHour);

					// Calculate exact position within the hour (0-60 minutes)
					const positionInHour = (x % effectiveColumnWidth) / effectiveColumnWidth;
					const minutes = Math.floor(positionInHour * 60);
					dropDate.setMinutes(minutes, 0, 0);
				} else if (viewMode === 'day') {
					// Calculate which day and position within that day
					const dayIndex = Math.floor(x / effectiveColumnWidth);
					const dayIndexClamped = Math.max(0, Math.min(dayIndex, dateRange.length - 1));
					const targetDate = dateRange[dayIndexClamped];
					dropDate = new Date(targetDate);

					// Calculate exact time within the day (0-24 hours)
					const positionInDay = (x % effectiveColumnWidth) / effectiveColumnWidth;
					const hours = Math.floor(positionInDay * 24);
					const minutes = Math.floor((positionInDay * 24 - hours) * 60);
					dropDate.setHours(hours, minutes, 0, 0);
				} else {
					// Month view - use day-based calculation
					const dayIndex = Math.floor(x / effectiveColumnWidth);
					const dayIndexClamped = Math.max(0, Math.min(dayIndex, dateRange.length - 1));
					const targetDate = dateRange[dayIndexClamped];
					dropDate = new Date(targetDate);
					dropDate.setHours(6, 0, 0, 0);
				}
			} else {
				dropDate = new Date(timelineStart);
				dropDate.setHours(6, 0, 0, 0);
			}

			if (isScheduled) {
				const scheduledMO = draggedMO || scheduledMOs.find((mo) => mo.id === moId);
				if (!scheduledMO || scheduledMO.locked) {
					if (originalMOs.length > 0) {
						setScheduledMOs([...originalMOs]);
					}
					setDraggedMO(null);
					setOriginalMOs([]);
					return;
				}

				const targetMachine = machineMap.get(targetMachineId);
				if (!targetMachine) {
					if (originalMOs.length > 0) {
						setScheduledMOs([...originalMOs]);
					}
					setDraggedMO(null);
					setOriginalMOs([]);
					alert(`Machine ${targetMachineId} not found`);
					return;
				}

				let targetMachineMOs = scheduledMOs.filter((mo) => mo.machineId === targetMachineId && mo.id !== moId);
				const durationMs = scheduledMO.endTime.getTime() - scheduledMO.startTime.getTime();
				const leftMO = targetMachineMOs
					.filter((mo) => mo.endTime <= dropDate)
					.sort((a, b) => b.endTime.getTime() - a.endTime.getTime())[0];
				const rightMO = targetMachineMOs
					.filter((mo) => mo.startTime > dropDate)
					.sort((a, b) => a.startTime.getTime() - b.startTime.getTime())[0];

				let newStartTime: Date;
				if (leftMO) {
					newStartTime = new Date(leftMO.endTime);
				} else {
					newStartTime = new Date(dropDate);
					newStartTime.setHours(6, 0, 0, 0);
				}

				const newEndTime = new Date(newStartTime.getTime() + durationMs);
				let updatedMOs = [...scheduledMOs];

				if (draggedMO && draggedMO.machineId !== targetMachineId && originalMOs.length > 0) {
					const originalTargetMachineMOs = originalMOs.filter((mo) => mo.machineId === targetMachineId);
					targetMachineMOs = originalTargetMachineMOs;
					const leftMOOriginal = targetMachineMOs
						.filter((mo) => mo.endTime <= dropDate)
						.sort((a, b) => b.endTime.getTime() - a.endTime.getTime())[0];
					const rightMOOriginal = targetMachineMOs
						.filter((mo) => mo.startTime > dropDate)
						.sort((a, b) => a.startTime.getTime() - b.startTime.getTime())[0];

					if (leftMOOriginal) {
						newStartTime = new Date(leftMOOriginal.endTime);
					} else {
						newStartTime = new Date(dropDate);
						newStartTime.setHours(6, 0, 0, 0);
					}

					const newEndTimeOriginal = new Date(newStartTime.getTime() + durationMs);
					updatedMOs = scheduledMOs.map((mo) => {
						if (mo.machineId === targetMachineId) {
							const originalMO = originalMOs.find((orig) => orig.id === mo.id);
							if (originalMO) {
								return originalMO;
							}
						}
						return mo;
					});

					if (rightMOOriginal && newEndTimeOriginal > rightMOOriginal.startTime) {
						const shiftAmount = newEndTimeOriginal.getTime() - rightMOOriginal.startTime.getTime();
						updatedMOs = updatedMOs.map((mo) => {
							if (mo.machineId === targetMachineId && mo.startTime >= rightMOOriginal.startTime) {
								const newStart = new Date(mo.startTime.getTime() + shiftAmount);
								const duration = mo.endTime.getTime() - mo.startTime.getTime();
								return {
									...mo,
									startTime: newStart,
									endTime: new Date(newStart.getTime() + duration),
								};
							}
							return mo;
						});
					}

					newEndTime.setTime(newStartTime.getTime() + durationMs);
				} else {
					if (rightMO && newEndTime > rightMO.startTime) {
						const shiftAmount = newEndTime.getTime() - rightMO.startTime.getTime();
						updatedMOs = updatedMOs.map((mo) => {
							if (mo.machineId === targetMachineId && mo.startTime >= rightMO.startTime) {
								const newStart = new Date(mo.startTime.getTime() + shiftAmount);
								const duration = mo.endTime.getTime() - mo.startTime.getTime();
								return {
									...mo,
									startTime: newStart,
									endTime: new Date(newStart.getTime() + duration),
								};
							}
							return mo;
						});
					}
				}

				const updatedMO: ScheduledMO = {
					...scheduledMO,
					machineId: targetMachineId,
					startTime: newStartTime,
					endTime: newEndTime,
				};

				updatedMOs.push(updatedMO);
				updatedMOs.sort((a, b) => {
					if (a.machineId !== b.machineId) {
						return a.machineId.localeCompare(b.machineId);
					}
					return a.startTime.getTime() - b.startTime.getTime();
				});

				setScheduledMOs(updatedMOs);
				setDraggedMO(null);
				setOriginalMOs([]);
			} else {
				const moIndex = queueMOs.findIndex((mo) => mo.id === moId);
				if (moIndex === -1) {
					setDraggedQueueMO(null);
					setQueueDragPosition(null);
					return;
				}

				const queueMO = queueMOs[moIndex];
				const targetMachine = machineMap.get(targetMachineId);

				if (!targetMachine) {
					alert(`Machine ${targetMachineId} not found`);
					return;
				}

				// Config-mismatch warning (Kari): if the MO's config differs from the
				// target machine, ask before committing. Overriding stays possible.
				if (isConfigMismatch(targetMachine.config, queueMO.machineConfig)) {
					setConfigMismatchDialog({
						info: {
							machineId: targetMachineId,
							machineConfig: extractConfigPart(targetMachine.config),
							moConfig: extractConfigPart(queueMO.machineConfig),
							moCount: 1,
						},
						onProceed: () => {
							setConfigMismatchDialog(null);
							commitQueueDrop(queueMO, targetMachineId, dropDate);
						},
					});
					return;
				}

				commitQueueDrop(queueMO, targetMachineId, dropDate);
			}
		},
		[
			draggedMO,
			scheduledMOs,
			queueMOs,
			machines,
			dayColumnWidth,
			dateRange,
			hourRange,
			timelineStart,
			machineMap,
			viewMode,
			claims,
			showToast,
			canEditMachineInSite,
			commitQueueDrop,
		],
	);

	const handleDragOver = useCallback(
		(e: React.DragEvent, targetMachineId: string, timelineContainer?: HTMLDivElement) => {
			// Allow drops from queue panel (unscheduled MOs) - preventDefault is required for drop to work
			// Check if this is a native HTML5 drag (from queue panel) vs DragDropContext drag
			// Native drags will have types set, DragDropContext drags won't
			const hasData = e.dataTransfer.types.length > 0;
			if (hasData && draggedQueueMO) {
				e.preventDefault();
				e.stopPropagation();
				// Set drop effect to copy for queue MOs
				e.dataTransfer.dropEffect = 'copy';

				// Calculate drop position for visual feedback
				let dropDate: Date;
				if (timelineContainer) {
					const rect = timelineContainer.getBoundingClientRect();
					const x = e.clientX - rect.left;

					// Calculate effective column width based on view mode
					let effectiveColumnWidth: number;
					if (viewMode === 'hourly' && hourRange.length > 0) {
						// For hourly view, calculate width per hour
						const containerWidth = rect.width;
						effectiveColumnWidth = Math.max(50, containerWidth / hourRange.length);
					} else if (viewMode === 'day') {
						// For day view, calculate width per day
						const containerWidth = rect.width;
						effectiveColumnWidth = Math.max(200, containerWidth / dateRange.length);
					} else {
						// For month view, use dayColumnWidth
						effectiveColumnWidth = dayColumnWidth;
					}

					if (viewMode === 'hourly' && hourRange.length > 0) {
						// Calculate which hour column and position within that hour
						const hourIndex = Math.floor(x / effectiveColumnWidth);
						const hourIndexClamped = Math.max(0, Math.min(hourIndex, hourRange.length - 1));
						const targetHour = hourRange[hourIndexClamped];
						dropDate = new Date(targetHour);

						// Calculate exact position within the hour (0-60 minutes)
						const positionInHour = (x % effectiveColumnWidth) / effectiveColumnWidth;
						const minutes = Math.floor(positionInHour * 60);
						dropDate.setMinutes(minutes, 0, 0);
					} else if (viewMode === 'day') {
						// Calculate which day and position within that day
						const dayIndex = Math.floor(x / effectiveColumnWidth);
						const dayIndexClamped = Math.max(0, Math.min(dayIndex, dateRange.length - 1));
						const targetDate = dateRange[dayIndexClamped];
						dropDate = new Date(targetDate);

						// Calculate exact time within the day (0-24 hours)
						const positionInDay = (x % effectiveColumnWidth) / effectiveColumnWidth;
						const hours = Math.floor(positionInDay * 24);
						const minutes = Math.floor((positionInDay * 24 - hours) * 60);
						dropDate.setHours(hours, minutes, 0, 0);
					} else {
						// Month view - use day-based calculation
						const dayIndex = Math.floor(x / effectiveColumnWidth);
						const dayIndexClamped = Math.max(0, Math.min(dayIndex, dateRange.length - 1));
						const targetDate = dateRange[dayIndexClamped];
						dropDate = new Date(targetDate);
						dropDate.setHours(6, 0, 0, 0);
					}
				} else {
					dropDate = new Date(timelineStart);
					dropDate.setHours(6, 0, 0, 0);
				}

				setQueueDragPosition({ machineId: targetMachineId, dropDate });
			}
		},
		[draggedQueueMO, dayColumnWidth, dateRange, hourRange, timelineStart, viewMode],
	);

	if ((!shuffleMode && (isPending || isMachineCapacityPending)) || isUnscheduledMosPending) {
		return (
			<Box
				sx={{
					minHeight: 'calc(100vh - 75px)',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'center',
					alignItems: 'center',
					gap: 2,
					backgroundColor: '#f9fafb',
				}}
			>
				<Spinner />
				<Typography variant='h6' sx={{ color: 'text.primary' }}>
					Loading schedule data...
				</Typography>
			</Box>
		);
	}

	// Show error state
	if (error) {
		const errorMessage = error instanceof Error ? error.message : 'Failed to load schedule data';
		return (
			<Box
				sx={{
					minHeight: 'calc(100vh - 75px)',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'center',
					alignItems: 'center',
					gap: 2,
					backgroundColor: '#f9fafb',
					padding: 4,
				}}
			>
				<Typography variant='h6' sx={{ color: 'error.main' }}>
					Error loading schedule data
				</Typography>
				<Typography variant='body2' sx={{ color: 'text.secondary' }}>
					{errorMessage}
				</Typography>
				<Button
					variant='contained'
					onClick={() => {
						refetch();
					}}
				>
					Retry
				</Button>
			</Box>
		);
	}

	return (
		<div className='flex flex-col bg-gray-50' style={{ height: 'calc(100vh - 75px)' }}>
			<Header />

			<Toolbar
				scheduledCount={matchingVisibleMOsCount}
				scheduledQuantity={scheduledQuantity}
				unscheduledCount={filteredQueue.length}
				unscheduledQuantity={unscheduledQuantity}
				changeovers={changeovers}
				onSave={handleSave}
				onFinalize={handleFinalize}
				onUndo={handleUndo}
				onChangeoverClick={handleToggleChangeover}
				shuffleMode={shuffleMode}
				onShuffleModeToggle={handleToggleShuffle}
				isSaving={saveScheduleMutation.isPending}
				isFinalizing={finalizeScheduleMutation.isPending}
				isResetting={resetScheduleMutation.isPending}
				isAutoScheduling={autoScheduleMutation.isPending}
				autoScheduleModeInFlight={autoScheduleModeInFlight}
				onAutoSchedule={handleAutoSchedule}
				onRollbackAutoSchedule={handleRollbackAutoSchedule}
				isRollingBackAutoSchedule={rollbackAutoScheduleMutation.isPending}
				canRollbackAutoSchedule={canRollbackAutoSchedule}
				isLoadingIntermediateSchedule={shuffleMode && isPending}
				selectedLocations={selectedLocations}
				onToggleLocation={toggleGlobalLocation}
				scheduleLocation={location}
			/>
			<Suspense fallback={null}>
				<ChangeoverModal
					show={showChangeoverDetails}
					onClose={handleCloseChangeover}
					changeovers={changeovers}
				/>
			</Suspense>

			<FrozenPeriodDialog
				open={pendingPrintedReschedule !== null || pendingBulkPrintedMove !== null}
				mos={
					pendingBulkPrintedMove
						? pendingBulkPrintedMove.printedMOs
						: pendingPrintedReschedule
							? [pendingPrintedReschedule.mo]
							: []
				}
				targetMachineId={
					pendingBulkPrintedMove?.targetMachineId ?? pendingPrintedReschedule?.targetMachineId
				}
				onConfirm={
					pendingBulkPrintedMove ? handleConfirmBulkPrintedMove : handleConfirmPrintedReschedule
				}
				onCancel={
					pendingBulkPrintedMove ? handleCancelBulkPrintedMove : handleCancelPrintedReschedule
				}
			/>

			<UnsavedChangesDialog
				open={unsavedChangesDialogOpen}
				onProceed={handleProceedExit}
				onCancel={handleCancelExit}
			/>

			<MoveToUnscheduledDialog
				open={moveToUnscheduledDialogOpen}
				mo={moToMove}
				onConfirm={handleConfirmMoveToUnscheduled}
				onCancel={handleCancelMoveToUnscheduled}
			/>

			<AbandonMOsDialog
				open={abandonMOsDialogOpen}
				selectedCount={selectedQueueMOs.size}
				isPending={abandonMosMutation.isPending}
				onCancel={handleCloseAbandonMOsDialog}
				onConfirm={handleConfirmAbandonMOs}
			/>

			<ConflictModal
				open={conflictModalState.open}
				duplicates={conflictModalState.duplicates}
				onClose={() => setConflictModalState({ open: false, duplicates: [] })}
				isFinalizing={finalizeScheduleMutation.isPending}
				onRemoveFromMySchedule={(moIds, andFinalize) => {
					// Normalize ids (the backend sometimes returns the bare numeric mo, sometimes
					// the "MO" prefixed id — accept either by stripping the prefix for comparison).
					const stripMO = (s: string) => String(s).replace(/^MO/i, '');
					const targetIds = new Set(moIds.map(stripMO));
					setScheduledMOs((prev) =>
						prev.filter((mo) => {
							const candidates = [mo.id, mo.originalMo].filter(Boolean) as string[];
							return !candidates.some((c) => targetIds.has(stripMO(c)));
						}),
					);
					setSelectedMOs(new Set());
					setSelectedMO(null);
					setConflictModalState({ open: false, duplicates: [] });
					if (andFinalize) {
						// Defer one tick so the setScheduledMOs commit is in effect before Finalize reads it.
						setTimeout(() => {
							handleFinalize(true);
						}, 0);
					}
				}}
			/>

			<ConfigMismatchDialog
				open={configMismatchDialog !== null}
				info={configMismatchDialog?.info ?? null}
				onCancel={() => {
					// Abort the pending schedule and clear any dangling drag state.
					setConfigMismatchDialog(null);
					setDraggedQueueMO(null);
					setQueueDragPosition(null);
				}}
				onProceed={() => configMismatchDialog?.onProceed()}
			/>

			<SetPickerDialog
				open={pendingAutoStep !== null}
				site={(selectedLocations[0] ?? ScheduleFacilityCode.NFLD) === ScheduleFacilityCode.WTBY ? 'wtby' : 'nfld'}
				step={pendingAutoStep}
				person={identity && identity !== 'other' ? identity : undefined}
				isRunning={autoScheduleMutation.isPending}
				onClose={() => setPendingAutoStep(null)}
				onConfirm={runAutoScheduleForSet}
			/>

			<div className='flex-1 flex overflow-hidden'>
				{/* Left Side - Filters (QueuePanel) */}
				<QueuePanel
					showQueue={showQueue}
					filteredQueue={filteredQueue}
					queueSearch={queueSearch}
					queueFilter={queueFilter}
					editableMachines={editableMachines}
					filterOptions={filterOptions}
					machines={machines}
					selectedMachines={selectedMachines}
					shuffleMode={shuffleMode}
					onToggleQueue={handleToggleQueue}
					onSearchChange={setQueueSearch}
					onFilterChange={setQueueFilter}
					onDragStart={handleQueueDragStart}
					onMachinesChange={setSelectedMachines}
					highlightedMOId={highlightedQueueMOIds}
					selectedQueueMOs={selectedQueueMOs}
					onQueueMOCheckboxToggle={handleQueueMOCheckboxToggle}
					onAppendToMachine={handleAppendQueueMOsToMachine}
					onAbandonSelected={handleOpenAbandonMOsDialog}
					isAbandonPending={abandonMosMutation.isPending}
					queueMOs={queueMOs}
					onExportCsv={handleExportUnscheduledCsv}
					isExportingCsv={exportUnscheduledMosMutation.isPending}
					onSyncQueue={handleSyncQueue}
					isSyncingQueue={syncQueueMutation.isPending}
					canSyncQueue={identity === 'kari' || identity === 'mark' || identity === 'other'}
				/>

				{/* Right Side - Table on top, Gantt below */}
				<div className='flex-1 flex flex-col overflow-hidden'>
					{/* Table Section - Top with max 5 visible rows */}
					<ScheduleTableWrapper
						allSchedules={getFilteredScheduledMOs}
						draggedItem={draggedItem}
						getSKUColor={getSKUColor}
						visibleMachinesCount={visibleMachines.length}
						totalMachinesCount={machines.length}
						scheduledMOsCount={scheduledMOs.length}
						visibleMOsCount={matchingVisibleMOsCount}
						onFilterClick={(e: React.MouseEvent<HTMLButtonElement>) => {
							setScheduledFilterAnchorEl(e.currentTarget);
							setScheduledFilterModalOpen(true);
						}}
						hasActiveFilters={hasActiveScheduledFilters}
					/>

					{/* Multi-user status banner — explains when read-only rows are visible.
					    Three cases:
					      1) Scheduler with "view all" on → some rows are the other planner's, read-only
					      2) Supervisor (Other) → every row is read-only across the board
					      3) Otherwise hidden */}
					{identity === 'other' && (
						<div className='flex items-center justify-between px-4 py-2 bg-slate-100 border-b border-slate-200 text-sm text-slate-700'>
							<div className='flex items-center gap-2'>
								<Eye size={14} className='text-slate-500' />
								<span>
									<strong>Supervisor view</strong> — read only across both facilities.
								</span>
							</div>
						</div>
					)}
					{(identity === 'kari' || identity === 'mark') && !myMachinesOnly && (
						<div className='flex items-center justify-between px-4 py-2 bg-amber-50 border-b border-amber-200 text-sm text-amber-900'>
							<div className='flex items-center gap-2'>
								<Eye size={14} className='text-amber-700' />
								<span>
									Viewing all machines — rows outside <strong>{PLANNER_IDENTITY_LABEL[identity]}</strong>'s
									assignment are read-only.
								</span>
							</div>
							<button
								type='button'
								onClick={() => {
									myMachinesOnlyTouchedRef.current = true;
									setMyMachinesOnly(true);
								}}
								className='text-xs font-semibold px-3 py-1 rounded-md bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 transition-colors'
							>
								Show only mine
							</button>
						</div>
					)}

					{/* Gantt Chart Section - Bottom with its own scroll.
					    overflow-hidden here (not overflow-auto) so the GanttChart's inner scroll
					    container is the single scroll parent of the Droppable — required by
					    @hello-pangea/dnd to avoid the "nested scroll container" warning. */}
					<div className='flex-1 overflow-hidden relative' style={{ minHeight: 0 }}>
						{shuffleMode && isPending && (
							<div
								className='absolute inset-0 bg-white bg-opacity-80 flex flex-col items-center justify-center z-50'
								style={{ backdropFilter: 'blur(2px)' }}
							>
								<Spinner />
								<Typography variant='h6' sx={{ color: 'text.primary', mt: 2 }}>
									Loading intermediate schedule...
								</Typography>
							</div>
						)}
						<DragDropContext onDragStart={onDragStart} onDragUpdate={onDragUpdate} onDragEnd={onDragEnd}>
							<GanttChart
								viewMode={viewMode}
								timelineStart={timelineStart}
								timelineEnd={timelineEnd}
								numDays={numDays}
								dateRange={dateRange}
								hourRange={hourRange}
								dayColumnWidth={dayColumnWidth}
								zoomLevel={zoomLevel}
								onZoomChange={handleZoomChange}
								onZoomDragStart={handleZoomDragStart}
								onZoomDragEnd={handleZoomDragEnd}
								isZoomDragging={isZoomDragging}
								scheduledSearch={scheduledSearch}
								onScheduledSearchChange={setScheduledSearch}
								visibleMachines={visibleMachines}
								editableMachines={editableMachines}
								machineRemainingCapacityMap={machineRemainingCapacityMap}
								machineCapacitySortOrder={machineCapacitySortOrder}
								onMachineCapacitySortOrderChange={setMachineCapacitySortOrder}
								visibleMOs={visibleMOs}
								selectedMO={selectedMO}
								selectedMOs={selectedMOs}
								draggedItem={draggedItem}
								dragDestination={dragDestination}
								draggedQueueMO={draggedQueueMO}
								queueDragPosition={queueDragPosition}
								pulseAnimation={pulseAnimation}
								shuffleMode={shuffleMode}
								scrollToMOId={scrollToMOId}
								scheduledScrollTrigger={scheduledScrollTrigger}
								canEditMachineInSite={canEditMachineInSite}
								onViewModeChange={handleViewModeChange}
								onDrop={handleDrop}
								onDragOver={handleDragOver}
								onMOClick={handleMOClick}
								onMOCheckboxToggle={handleMOCheckboxToggle}
								onMoveMOsToMachine={handleMoveMOsToMachine}
								onMoveMOsToUnscheduled={handleMoveMultipleMOsToUnscheduled}
								onClearSelection={handleClearSelection}
								designVariant={ganttDesign}
								pendingClaimMOIds={claims.pendingClaims}
								dropTimeResolverRef={dropTimeResolverRef}
							/>
						</DragDropContext>
					</div>
				</div>

				<MODetailsPanel
					selectedMO={selectedMO}
					onClose={handleCloseMODetails}
					onMoveToUnscheduled={handleMoveToUnscheduled}
				/>
			</div>

			<Footer
				machineCount={visibleMachines.length}
				scheduledMOCount={matchingVisibleMOsCount}
				changeovers={changeovers}
			/>

			{/* Scheduled MOs Filter Popover */}
			<FilterModal
				open={scheduledFilterModalOpen}
				anchorEl={scheduledFilterAnchorEl}
				onClose={() => {
					setScheduledFilterModalOpen(false);
				}}
				onApply={(search: string, filter: QueueFilter, machines: string[]) => {
					setScheduledSearch(search);
					setScheduledFilter(filter);
					setSelectedMachines(machines);
					setScheduledFilterModalOpen(false);
				}}
				queueSearch={scheduledSearch}
				queueFilter={scheduledFilter}
				selectedMachines={selectedMachines}
				filterOptions={filterOptions}
				machines={machines}
				title='Filter Scheduled MOs'
				placement='bottom-end'
				showRemainingCapacityFilter
				myMachinesOnly={
					identity === 'kari' || identity === 'mark' ? myMachinesOnly : undefined
				}
				onToggleMyMachinesOnly={
					identity === 'kari' || identity === 'mark'
						? () => {
								myMachinesOnlyTouchedRef.current = true;
								setMyMachinesOnly((v) => !v);
							}
						: undefined
				}
			/>
		</div>
	);
};

export default CHMScheduleApp;
