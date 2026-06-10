import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
	Tooltip,
	FormControl,
	InputLabel,
	Select,
	MenuItem,
	Pagination,
	TextField,
	InputAdornment,
	Button,
	IconButton,
} from '@mui/material';
import { Droppable, Draggable, DraggableProvided, DraggableStateSnapshot } from '@hello-pangea/dnd';
import { ArrowDownUp, ChevronDown, Lock, Search } from 'lucide-react';
import { Machine, ScheduledMO, QueueMO } from '../types';
import MOBlock from './MOBlock';
import { isDowntimeOrChangeover, getEventTypeColorAndLabel, getBorderColor, getMachineConfigColor } from '../utils';
import AddToMachineButton from './AddToMachineButton';
import MoveToUnscheduledButton from './MoveToUnscheduledButton';
import ZoomSlider from './ZoomSlider';

interface GanttChartProps {
	viewMode: string;
	timelineStart: Date;
	timelineEnd: Date;
	numDays: number;
	dateRange: Date[];
	hourRange?: Date[];
	dayColumnWidth: number;
	zoomLevel: number;
	onZoomChange: (zoom: number) => void;
	onZoomDragStart?: () => void;
	onZoomDragEnd?: () => void;
	isZoomDragging?: boolean;
	scheduledSearch?: string;
	onScheduledSearchChange?: (search: string) => void;
	visibleMachines: Machine[];
	machineRemainingCapacityMap: Map<string, number>;
	machineCapacitySortOrder: 'original' | 'asc' | 'desc';
	onMachineCapacitySortOrderChange: (order: 'original' | 'asc' | 'desc') => void;
	visibleMOs: Array<{ mo: ScheduledMO; matchesFilter?: boolean }>;
	selectedMO: ScheduledMO | null;
	selectedMOs: Set<string>;
	draggedItem: { machineId: string; index: number } | null;
	dragDestination: { droppableId: string; index: number } | null;
	draggedQueueMO: QueueMO | null;
	queueDragPosition: { machineId: string; dropDate: Date } | null;
	pulseAnimation: any;
	shuffleMode: boolean;
	scrollToMOId?: string | null;
	/** Changes when scheduled search/filters change so we re-scroll even if the first visible MO id is unchanged. */
	scheduledScrollTrigger?: string;
	/** Returns true if the current planner is allowed to edit this machine on this site. */
	canEditMachineInSite: (machineId: string) => boolean;
	/** Subset of machines the current planner can edit. Used to limit the "Add to Machine" dropdown. */
	editableMachines?: Machine[];
	onViewModeChange: (mode: string) => void;
	onDrop: (e: React.DragEvent, targetMachineId: string, timelineContainer?: HTMLDivElement) => void;
	onDragOver: (e: React.DragEvent, targetMachineId: string, timelineContainer?: HTMLDivElement) => void;
	onMOClick: (
		mo: ScheduledMO,
		event?: React.MouseEvent,
		options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
	) => void;
	onMOCheckboxToggle: (
		moId: string,
		checked: boolean,
		options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
	) => void;
	onMoveMOsToMachine: (machineId: string) => void;
	onMoveMOsToUnscheduled: () => void;
	onClearSelection?: () => void;
	/** Visual variant — controlled by GANTT_DESIGN_VARIANT in CHMScheduleApp.tsx. No runtime toggle. */
	designVariant?: 'classic' | 'new';
	/** Layer 3: set of MO ids that have an in-flight claim acquire; renders amber-pending outline. */
	pendingClaimMOIds?: Set<string>;
	/**
	 * BUG-005: @hello-pangea/dnd computes the drop index from flow geometry, which is wrong for
	 * our absolutely-positioned timeline blocks. GanttChart populates this ref with a resolver
	 * that converts the live pointer position into the dropped TIME (ms); onDragEnd uses it to
	 * compute the real insert index instead of trusting the library's destination.index.
	 */
	dropTimeResolverRef?: React.MutableRefObject<((machineId: string, excludeMoId?: string) => number | null) | null>;
}

// Perf (Phase 2): in view mode we render MO blocks WITHOUT @hello-pangea/dnd Draggables (the
// ~1,600 of them are what the library measures and what makes view/edit sluggish). MOBlock only
// reads provided.innerRef + snapshot.isDragging when NOT disabled; since view mode is always
// "disabled" (!shuffleMode), these no-op stubs render the block identically to a disabled Draggable.
const STUB_DRAGGABLE_PROVIDED = {
	innerRef: () => {},
	draggableProps: {},
	dragHandleProps: null,
} as unknown as DraggableProvided;
const STUB_DRAGGABLE_SNAPSHOT = { isDragging: false, isDropAnimating: false } as unknown as DraggableStateSnapshot;

// Perf (Phase 1): an isolated HH:MM:SS clock with its own 1s timer. Re-renders ONLY this tiny
// leaf each second, so the now-line label/tooltip stay second-accurate while the parent Gantt
// updates coarsely (every 30s). Keeps the ~1,600-block tree out of the per-second render path.
const LiveClock: React.FC = React.memo(() => {
	const [now, setNow] = useState<Date>(() => new Date());
	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(id);
	}, []);
	return (
		<>
			{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
		</>
	);
});
LiveClock.displayName = 'LiveClock';

const GanttChart: React.FC<GanttChartProps> = ({
	viewMode,
	timelineStart,
	timelineEnd,
	numDays,
	dateRange,
	hourRange = [],
	dayColumnWidth,
	zoomLevel,
	onZoomChange,
	onZoomDragStart,
	onZoomDragEnd,
	isZoomDragging = false,
	scheduledSearch = '',
	onScheduledSearchChange,
	visibleMachines,
	machineRemainingCapacityMap,
	machineCapacitySortOrder,
	onMachineCapacitySortOrderChange,
	visibleMOs,
	dragDestination,
	selectedMO,
	selectedMOs,
	draggedItem,
	draggedQueueMO,
	queueDragPosition,
	pulseAnimation,
	shuffleMode,
	scrollToMOId,
	canEditMachineInSite,
	editableMachines,
	scheduledScrollTrigger = '',
	onViewModeChange,
	onDrop,
	onDragOver,
	onMOClick,
	onMOCheckboxToggle,
	onMoveMOsToMachine,
	onMoveMOsToUnscheduled,
	onClearSelection,
	designVariant = 'classic',
	pendingClaimMOIds,
	dropTimeResolverRef,
}) => {
	const isNew = designVariant === 'new';
	// New variant uses a slightly taller card so the 5 info lines can breathe;
	// classic keeps the original 106px row.
	const ROW_HEIGHT = isNew ? 118 : 106;
	const BLOCK_HEIGHT = isNew ? 108 : 94;
	const DOWNTIME_HEIGHT = isNew ? 18 : 26;
	const BLOCK_TOP = isNew ? 7 : 6;
	const ganttRef = useRef<HTMLDivElement>(null);
	const timelineContainerRef = useRef<HTMLDivElement>(null);
	// BUG-005: track the live pointer X so we can recover the real drop position on drop.
	// Capture-phase window listener so it fires even while @hello-pangea/dnd is dragging.
	const pointerXRef = useRef<number | null>(null);
	// P3: a vertical insertion line that follows the cursor during an in-Gantt drag, so it's clear
	// where the MO will land (matches the BUG-005 drop-time logic on release). Positioned directly
	// via refs on mousemove — no per-pixel React re-render.
	const dropLineRef = useRef<HTMLDivElement>(null);
	const draggingRef = useRef(false);
	useEffect(() => {
		const onMove = (e: MouseEvent) => {
			pointerXRef.current = e.clientX;
			const line = dropLineRef.current;
			const gantt = ganttRef.current;
			if (draggingRef.current && line && gantt) {
				const r = gantt.getBoundingClientRect();
				// Clamp to the timeline area (right of the 128px machine-label column).
				line.style.left = `${Math.max(r.left + 128, Math.min(e.clientX, r.right))}px`;
			}
		};
		window.addEventListener('mousemove', onMove, true);
		return () => window.removeEventListener('mousemove', onMove, true);
	}, []);

	// Show/position the drop line while a Gantt drag is active (driven by the draggedItem prop).
	useEffect(() => {
		draggingRef.current = Boolean(draggedItem);
		const line = dropLineRef.current;
		const gantt = ganttRef.current;
		if (!line) return;
		if (draggedItem && gantt) {
			const r = gantt.getBoundingClientRect();
			line.style.top = `${r.top}px`;
			line.style.height = `${r.height}px`;
			if (pointerXRef.current != null) {
				line.style.left = `${Math.max(r.left + 128, Math.min(pointerXRef.current, r.right))}px`;
			}
			line.style.display = 'block';
		} else {
			line.style.display = 'none';
		}
	}, [draggedItem]);
	const [currentTime, setCurrentTime] = useState<Date>(new Date());
	const hasUserScrolledRef = useRef<boolean>(false);
	const shouldAutoScrollRef = useRef<boolean>(true);
	const [containerWidth, setContainerWidth] = useState<number>(0);
	const [currentPage, setCurrentPage] = useState<number>(1);
	const machinesPerPage = 40;
	const [emptyStateLeft, setEmptyStateLeft] = useState<number>(0);
	const [timeWindow, setTimeWindow] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
	const windowRafIdRef = useRef<number | null>(null);
	const autoScrollRunIdRef = useRef(0);
	const pendingAnchorScrollRef = useRef<{ trigger: string; moId: string } | null>(null);

	type ScheduledMOWithPos = ScheduledMO & {
		_precalculatedStartOffset: number;
		_precalculatedWidth: number;
		_precalculatedEndOffset: number;
	};
	type MachineMoData = {
		mos: ScheduledMOWithPos[];
		starts: number[];
		ends: number[];
		indexById: Map<string, number>;
	};
	type VisibleMo = { mo: ScheduledMOWithPos; index: number };

	// Update current time every second
	useEffect(() => {
		const updateCurrentTime = () => {
			setCurrentTime(new Date());
		};

		// Update immediately
		updateCurrentTime();

		// Perf (Phase 1): this drives the now-line position + per-block isPast, so each tick
		// re-renders the whole Gantt. A 30s cadence is plenty (an MO flipping to "past" up to
		// 30s late is invisible) and cuts these full re-renders ~30x. The ticking HH:MM:SS clock
		// is handled separately by the isolated <LiveClock> leaf so it stays second-accurate.
		const interval = setInterval(updateCurrentTime, 30_000);

		return () => clearInterval(interval);
	}, []);

	// Calculate container width for day view and empty state position
	useEffect(() => {
		const updateContainerWidth = () => {
			if (ganttRef.current) {
				const width = ganttRef.current.clientWidth;
				if (width > 0) {
					setContainerWidth(width);
					// Calculate center position for empty state (accounting for machine column)
					setEmptyStateLeft(128 + (width - 128) / 2);
				}
			}
		};

		// Initial measurement with a small delay to ensure layout is complete
		const timeoutId = setTimeout(updateContainerWidth, 0);

		// Use ResizeObserver for dynamic width updates
		const resizeObserver = new ResizeObserver(() => {
			updateContainerWidth();
		});

		if (ganttRef.current) {
			resizeObserver.observe(ganttRef.current);
		}

		// Fallback to window resize
		window.addEventListener('resize', updateContainerWidth);

		// Update on scroll to keep it centered in viewport
		const handleScroll = () => {
			updateContainerWidth();
		};

		const scrollContainer = ganttRef.current;
		if (scrollContainer) {
			scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
		}

		return () => {
			clearTimeout(timeoutId);
			resizeObserver.disconnect();
			window.removeEventListener('resize', updateContainerWidth);
			if (scrollContainer) {
				scrollContainer.removeEventListener('scroll', handleScroll);
			}
		};
	}, [viewMode]); // Recalculate when view mode changes

	// Calculate base column width (without zoom)
	const baseColumnWidth = useMemo(() => {
		if (viewMode === 'day' && containerWidth > 0) {
			// For day view, each day takes the full available width
			const availableWidth = containerWidth - 128; // 128px is the machine column width
			return Math.max(200, availableWidth); // Minimum 200px, otherwise full width
		} else if (viewMode === 'hourly' && containerWidth > 0 && hourRange.length > 0) {
			// For hourly view, use full available width divided by number of hours
			const availableWidth = containerWidth - 128;
			return Math.max(50, availableWidth / hourRange.length); // Minimum 50px per hour (increased from 30px)
		} else {
			return dayColumnWidth;
		}
	}, [viewMode, containerWidth, hourRange.length, dayColumnWidth]);

	// Calculate effective column width with zoom applied - memoized for performance
	const effectiveColumnWidth = useMemo(() => {
		// Convert zoom level (0-100) to multiplier: 0 = 1.0x (current), 100 = 5.0x (max zoom)
		// Formula: multiplier = 1.0 + (zoomLevel / 100) * 4
		const zoomMultiplier = 1.0 + (zoomLevel / 100) * 4;
		return baseColumnWidth * zoomMultiplier;
	}, [baseColumnWidth, zoomLevel]);

	// BUG-005: invert the last pointer X into the dropped timestamp. A block's left within the
	// scrolling content is 128 (machine-label column) + (timeFromStart * effectiveColumnWidth),
	// so: timeFromStart = (clientX - ganttLeft + scrollLeft - 128) / effectiveColumnWidth.
	// onDragEnd turns this into an insert index by counting MOs that start before it — robust to
	// @hello-pangea/dnd's broken geometry index for absolutely-positioned blocks.
	const resolveDropTime = useCallback((machineId: string, excludeMoId?: string): number | null => {
		const x = pointerXRef.current;
		if (x == null) return null;
		// Insert the dragged MO just before the first block on the target machine whose left edge
		// sits to the RIGHT of the drop point. Returning (that block's start - 1ms) lets onDragEnd
		// translate it into a full-array index by counting MOs that start earlier — robust to
		// @hello-pangea/dnd's bad geometry index, to off-screen/clamped blocks (left:0 MOs that
		// start before the view), and to windowing (we key off real start times, not indices).
		const els = Array.from(
			document.querySelectorAll(`[data-testid="mo-block"][data-machine="${machineId}"][data-start]`),
		) as HTMLElement[];
		let nextStart: number | null = null;
		for (const el of els) {
			if (excludeMoId && el.getAttribute('data-mo-id') === excludeMoId) continue;
			const t = Date.parse(el.getAttribute('data-start') || '');
			if (!Number.isFinite(t)) continue;
			if (el.getBoundingClientRect().left > x) {
				if (nextStart === null || t < nextStart) nextStart = t;
			}
		}
		// No block to the right → dropped at/after the end → append (very large time).
		return nextStart === null ? Number.MAX_SAFE_INTEGER : nextStart - 1;
	}, []);

	useEffect(() => {
		if (!dropTimeResolverRef) return;
		dropTimeResolverRef.current = resolveDropTime;
		return () => {
			if (dropTimeResolverRef) dropTimeResolverRef.current = null;
		};
	}, [dropTimeResolverRef, resolveDropTime]);

	// Calculate current time position in the timeline
	const getCurrentTimePosition = () => {
		if (viewMode === 'hourly' && hourRange.length > 0) {
			// For hourly view, find the exact hour position and add minutes within that hour
			const currentHour = new Date(currentTime);
			const minutes = currentTime.getMinutes();
			const seconds = currentTime.getSeconds();
			currentHour.setMinutes(0, 0, 0);

			// Find the index of the current hour in hourRange
			const hourIndex = hourRange.findIndex((hour) => {
				return hour.getTime() === currentHour.getTime();
			});

			if (hourIndex === -1) {
				return null; // Current time is outside the visible timeline
			}

			// Calculate position: hour index * column width + (minutes + seconds/60) / 60 * column width
			const minutesFraction = (minutes + seconds / 60) / 60; // Fraction of hour (0 to 1)
			const position = hourIndex * effectiveColumnWidth + minutesFraction * effectiveColumnWidth;

			// Clamp position to be within the timeline
			if (position < 0 || position > hourRange.length * effectiveColumnWidth) {
				return null;
			}

			return position;
		}

		// For day and month views
		if (currentTime < timelineStart || currentTime > timelineEnd) {
			return null; // Current time is outside the visible timeline
		}

		const timeDiff = currentTime.getTime() - timelineStart.getTime();
		const daysDiff = timeDiff / (1000 * 60 * 60 * 24);
		const position = daysDiff * effectiveColumnWidth;

		// Clamp position to be within the timeline
		const totalWidth = viewMode === 'day' ? numDays * effectiveColumnWidth : numDays * effectiveColumnWidth;
		if (position < 0 || position > totalWidth) {
			return null;
		}

		return position;
	};

	const currentTimePosition = getCurrentTimePosition();

	// Reset auto-scroll flag when view mode or timeline changes
	useEffect(() => {
		shouldAutoScrollRef.current = true;
		hasUserScrolledRef.current = false;
	}, [viewMode, timelineStart, timelineEnd]);

	// Auto-scroll to current time when component mounts or timeline changes (only if user hasn't scrolled)
	useEffect(() => {
		if (
			currentTimePosition !== null &&
			ganttRef.current &&
			shouldAutoScrollRef.current &&
			!hasUserScrolledRef.current
		) {
			const scrollContainer = ganttRef.current;
			// Position the current time line about 200px from the left edge of the viewport
			// Account for the machine column width (128px) and add 200px offset
			const scrollLeft = currentTimePosition + 128 - 200;

			// Smooth scroll to position the current time line slightly to the right of left edge
			// Use a delay to ensure the DOM is ready and timeline is fully rendered
			const timeoutId = setTimeout(() => {
				if (!hasUserScrolledRef.current && shouldAutoScrollRef.current && ganttRef.current) {
					scrollContainer.scrollTo({
						left: Math.max(0, scrollLeft),
						behavior: 'smooth',
					});
					// Mark that we've done the initial auto-scroll
					shouldAutoScrollRef.current = false;
				}
			}, 500); // Increased delay to ensure timeline is fully rendered

			return () => clearTimeout(timeoutId);
		}
	}, [viewMode, currentTimePosition, timelineStart, timelineEnd]);

	// Scroll to current time when zoom drag ends
	const prevIsZoomDraggingRef = useRef<boolean>(false);
	useEffect(() => {
		// Check if zoom dragging just ended (was true, now false)
		if (prevIsZoomDraggingRef.current && !isZoomDragging) {
			// Zoom drag just ended, scroll to current time
			if (currentTimePosition !== null && ganttRef.current) {
				// Position the current time line about 200px from the left edge of the viewport
				// Account for the machine column width (128px) and add 200px offset
				const scrollLeft = currentTimePosition + 128 - 200;
				// Use a small delay to ensure the DOM has updated with new zoom and column widths
				setTimeout(() => {
					if (ganttRef.current) {
						ganttRef.current.scrollTo({
							left: Math.max(0, scrollLeft),
							behavior: 'smooth',
						});
					}
				}, 100);
			}
		}
		// Update the ref for next render
		prevIsZoomDraggingRef.current = isZoomDragging;
	}, [isZoomDragging, currentTimePosition]);

	// Track user manual scrolling
	useEffect(() => {
		const scrollContainer = ganttRef.current;
		if (!scrollContainer) return;

		const handleScroll = () => {
			// Only mark as user-scrolled if it's not our programmatic scroll
			// We can detect this by checking if the scroll happened without our timeout
			if (!shouldAutoScrollRef.current) {
				hasUserScrolledRef.current = true;
			}
		};

		scrollContainer.addEventListener('scroll', handleScroll, { passive: true });

		return () => {
			scrollContainer.removeEventListener('scroll', handleScroll);
		};
	}, []);

	// Track horizontal scroll window for MO virtualization
	useEffect(() => {
		const scrollContainer = ganttRef.current;
		if (!scrollContainer) return;

		const updateWindow = () => {
			const viewportWidth = scrollContainer.clientWidth;
			const scrollLeft = scrollContainer.scrollLeft;
			const buffer = viewportWidth * 1.5;
			setTimeWindow({
				start: scrollLeft - buffer,
				end: scrollLeft + viewportWidth + buffer,
			});
		};

		const scheduleUpdate = () => {
			if (windowRafIdRef.current !== null) {
				cancelAnimationFrame(windowRafIdRef.current);
			}
			windowRafIdRef.current = requestAnimationFrame(updateWindow);
		};

		updateWindow();
		scrollContainer.addEventListener('scroll', scheduleUpdate, { passive: true });
		const resizeObserver = new ResizeObserver(scheduleUpdate);
		resizeObserver.observe(scrollContainer);

		return () => {
			scrollContainer.removeEventListener('scroll', scheduleUpdate);
			resizeObserver.disconnect();
			if (windowRafIdRef.current !== null) {
				cancelAnimationFrame(windowRafIdRef.current);
			}
		};
	}, []);

	// Align pagination with the anchor MO only when search/filters or the anchor id change — not when `currentPage` changes.
	// Do not add `visibleMachines` / `visibleMOs` to deps: new array identities each render would reset manual Pagination.
	useEffect(() => {
		if (!scrollToMOId) {
			pendingAnchorScrollRef.current = null;
			return;
		}

		pendingAnchorScrollRef.current = {
			trigger: scheduledScrollTrigger,
			moId: scrollToMOId,
		};

		const targetMO = visibleMOs.find((item) => item.mo.id === scrollToMOId)?.mo;
		if (!targetMO) return;

		const machineIndex = visibleMachines.findIndex((m) => m.id === targetMO.machineId);
		if (machineIndex === -1) return;

		const targetPage = Math.floor(machineIndex / machinesPerPage) + 1;
		setCurrentPage(targetPage);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: see comment above
	}, [scheduledScrollTrigger, scrollToMOId]);

	useEffect(() => {
		if (!scrollToMOId || !ganttRef.current) return;
		const pendingAnchor = pendingAnchorScrollRef.current;
		if (!pendingAnchor) return;
		if (pendingAnchor.moId !== scrollToMOId || pendingAnchor.trigger !== scheduledScrollTrigger) return;

		const targetMO = visibleMOs.find((item) => item.mo.id === scrollToMOId)?.mo;
		if (!targetMO) {
			pendingAnchorScrollRef.current = null;
			return;
		}

		const machineIndex = visibleMachines.findIndex((m) => m.id === targetMO.machineId);
		if (machineIndex === -1) {
			pendingAnchorScrollRef.current = null;
			return;
		}

		const targetPage = Math.floor(machineIndex / machinesPerPage) + 1;

		if (currentPage !== targetPage) {
			return;
		}

		const timeDiff = targetMO.startTime.getTime() - timelineStart.getTime();
		let startOffset: number;

		if (viewMode === 'hourly' && hourRange.length > 0) {
			const hoursDiff = timeDiff / (1000 * 60 * 60);
			startOffset = hoursDiff * effectiveColumnWidth;
		} else {
			const daysDiff = timeDiff / (1000 * 60 * 60 * 24);
			startOffset = daysDiff * effectiveColumnWidth;
		}

		const machineRowHeight = ROW_HEIGHT + 6;
		const indexWithinCurrentPage = machineIndex - (currentPage - 1) * machinesPerPage;
		const verticalOffset = indexWithinCurrentPage * machineRowHeight;

		const runId = ++autoScrollRunIdRef.current;
		const timeoutId = window.setTimeout(() => {
			if (runId !== autoScrollRunIdRef.current || !ganttRef.current) return;

			const horizontalScroll = Math.max(0, startOffset + 128 - 200);
			const viewportHeight = ganttRef.current.clientHeight;
			const verticalScroll = Math.max(0, verticalOffset - viewportHeight / 2 + machineRowHeight / 2);

			ganttRef.current.scrollTo({
				left: horizontalScroll,
				top: verticalScroll,
				behavior: 'smooth',
			});
			pendingAnchorScrollRef.current = null;
		}, 100);

		return () => clearTimeout(timeoutId);
	}, [
		scrollToMOId,
		scheduledScrollTrigger,
		visibleMOs,
		visibleMachines,
		currentPage,
		timelineStart,
		viewMode,
		hourRange.length,
		effectiveColumnWidth,
		containerWidth,
		dayColumnWidth,
		machinesPerPage,
	]);

	// Memoize formatDate function to avoid recreating on every render
	const formatDate = useCallback((date: Date): string => {
		const month = date.toLocaleDateString('en-US', { month: 'short' });
		const day = date.getDate();
		const hours = date.getHours().toString().padStart(2, '0');
		const minutes = date.getMinutes().toString().padStart(2, '0');
		return `${month} ${day}, ${hours}:${minutes}`;
	}, []);

	const paginatedMachines = useMemo(() => {
		const startIndex = (currentPage - 1) * machinesPerPage;
		const endIndex = startIndex + machinesPerPage;
		return visibleMachines.slice(startIndex, endIndex);
	}, [visibleMachines, currentPage]);

	// New-design helpers: contiguous month runs across `dateRange` for the top header band,
	// and contiguous machine-series runs for the row group headers.
	const monthGroups = useMemo(() => {
		if (viewMode === 'hourly' || dateRange.length === 0) return [] as { label: string; start: number; count: number }[];
		const groups: { label: string; start: number; count: number }[] = [];
		dateRange.forEach((d, i) => {
			const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
			const last = groups[groups.length - 1];
			if (last && last.label === label) {
				last.count += 1;
			} else {
				groups.push({ label, start: i, count: 1 });
			}
		});
		return groups;
	}, [dateRange, viewMode]);

	const [collapsedSeries, setCollapsedSeries] = useState<Set<string>>(new Set());
	const toggleSeriesCollapse = useCallback((series: string) => {
		setCollapsedSeries((prev) => {
			const next = new Set(prev);
			if (next.has(series)) next.delete(series);
			else next.add(series);
			return next;
		});
	}, []);

	const totalPages = Math.ceil(visibleMachines.length / machinesPerPage);

	const orderedVisibleMoIds = useMemo(() => {
		return visibleMachines.flatMap((machine) =>
			visibleMOs
				.filter((item) => item.mo.machineId === machine.id)
				.map((item) => item.mo)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
				.map((mo) => mo.id),
		);
	}, [visibleMachines, visibleMOs]);

	// Memoize machine MOs map with pre-calculated positions for performance
	const machineMOsMap = useMemo(() => {
		const map = new Map<string, MachineMoData>();
		const totalTimelineWidth =
			viewMode === 'hourly' && hourRange.length > 0
				? hourRange.length * effectiveColumnWidth
				: numDays * effectiveColumnWidth;

		visibleMachines.forEach((machine) => {
			const sorted = visibleMOs
				.filter((item) => item.mo.machineId === machine.id)
				.map((item) => item.mo)
				.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

			const mos: ScheduledMOWithPos[] = [];
			const starts: number[] = [];
			const ends: number[] = [];
			const indexById = new Map<string, number>();

			for (const mo of sorted) {
				let startOffset: number;
				let width: number;

				if (viewMode === 'hourly' && hourRange.length > 0) {
					const timeDiff = mo.startTime.getTime() - timelineStart.getTime();
					const hoursDiff = timeDiff / (1000 * 60 * 60);
					startOffset = hoursDiff * effectiveColumnWidth;
					const durationHours = (mo.endTime.getTime() - mo.startTime.getTime()) / (1000 * 60 * 60);
					width = durationHours * effectiveColumnWidth;
				} else {
					const timeDiff = mo.startTime.getTime() - timelineStart.getTime();
					const daysDiff = timeDiff / (1000 * 60 * 60 * 24);
					startOffset = daysDiff * effectiveColumnWidth;
					const durationDays = (mo.endTime.getTime() - mo.startTime.getTime()) / (1000 * 60 * 60 * 24);
					width = durationDays * effectiveColumnWidth;
				}

				const endOffset = startOffset + width;
				if (endOffset <= 0 || startOffset >= totalTimelineWidth || width <= 0) {
					continue;
				}

				const entry: ScheduledMOWithPos = {
					...mo,
					_precalculatedStartOffset: startOffset,
					_precalculatedWidth: width,
					_precalculatedEndOffset: endOffset,
				};
				indexById.set(mo.id, mos.length);
				mos.push(entry);
				starts.push(startOffset);
				ends.push(endOffset);
			}

			map.set(machine.id, { mos, starts, ends, indexById });
		});
		return map;
	}, [visibleMachines, visibleMOs, viewMode, hourRange, effectiveColumnWidth, numDays, timelineStart]);

	const lowerBound = useCallback((arr: number[], target: number) => {
		let left = 0;
		let right = arr.length;
		while (left < right) {
			const mid = (left + right) >> 1;
			if (arr[mid] < target) {
				left = mid + 1;
			} else {
				right = mid;
			}
		}
		return left;
	}, []);

	const upperBound = useCallback((arr: number[], target: number) => {
		let left = 0;
		let right = arr.length;
		while (left < right) {
			const mid = (left + right) >> 1;
			if (arr[mid] <= target) {
				left = mid + 1;
			} else {
				right = mid;
			}
		}
		return left;
	}, []);

	const getVisibleMOs = useCallback(
		(data: MachineMoData, machineId: string): VisibleMo[] => {
			if (!data || data.mos.length === 0) return [];
			const windowStart = timeWindow.start;
			const windowEnd = timeWindow.end;
			if (windowEnd <= windowStart) {
				return data.mos.map((mo, index) => ({ mo, index }));
			}

			const startIdx = lowerBound(data.ends, windowStart);
			const endIdxExclusive = upperBound(data.starts, windowEnd);
			const visible: VisibleMo[] = [];
			const seen = new Set<number>();

			for (let i = startIdx; i < endIdxExclusive; i += 1) {
				if (data.mos[i]) {
					visible.push({ mo: data.mos[i], index: i });
					seen.add(i);
				}
			}

			if (draggedItem && draggedItem.machineId === machineId) {
				const idx = draggedItem.index;
				if (!seen.has(idx) && data.mos[idx]) {
					visible.push({ mo: data.mos[idx], index: idx });
					seen.add(idx);
				}
			}

			if (selectedMO) {
				const idx = data.indexById.get(selectedMO.id);
				if (idx !== undefined && !seen.has(idx) && data.mos[idx]) {
					visible.push({ mo: data.mos[idx], index: idx });
					seen.add(idx);
				}
			}

			if (selectedMOs.size > 0) {
				selectedMOs.forEach((id) => {
					const idx = data.indexById.get(id);
					if (idx !== undefined && !seen.has(idx) && data.mos[idx]) {
						visible.push({ mo: data.mos[idx], index: idx });
						seen.add(idx);
					}
				});
			}

			return visible;
		},
		[timeWindow, lowerBound, upperBound, draggedItem, selectedMO, selectedMOs],
	);

	// Reset to page 1 when visibleMachines changes significantly
	useEffect(() => {
		if (currentPage > totalPages && totalPages > 0) {
			setCurrentPage(1);
		}
	}, [visibleMachines.length, totalPages, currentPage]);

	const handlePageChange = (_event: React.ChangeEvent<unknown>, page: number) => {
		setCurrentPage(page);
	};

	const nextMachineCapacitySortOrder =
		machineCapacitySortOrder === 'original' ? 'asc' : machineCapacitySortOrder === 'asc' ? 'desc' : 'original';

	const handleMachineCapacitySortClick = () => {
		onMachineCapacitySortOrderChange(nextMachineCapacitySortOrder);
	};

	const machineSortActionLabel =
		nextMachineCapacitySortOrder === 'asc'
			? 'Sort low to high'
			: nextMachineCapacitySortOrder === 'desc'
				? 'Sort high to low'
				: 'Reset sort';

	return (
		<div
			className='flex-1 flex flex-col h-full'
			style={{
				background: 'white',
				boxShadow: 'none',
				transform: 'none',
				padding: '0',
				border: 'none',
				animation: 'none',
				transition: 'all 0.3s ease',
				position: 'relative',
				overflow: 'hidden',
			}}
		>
			<div className='bg-white border-b px-4 py-3 flex-shrink-0' style={{ position: 'relative', zIndex: 1 }}>
				<div className='flex justify-between items-center text-sm'>
					<div className='flex items-center gap-3'>
						<span className='font-medium'>
							{viewMode === 'day'
								? `${timelineStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} - All Days`
								: viewMode === 'hourly'
									? `${timelineStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} - Hourly View`
									: `${timelineStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`}
						</span>
					</div>
					<div className='flex items-center gap-3 flex-1 justify-center'>
						{visibleMachines.length > 0 && totalPages > 1 && (
							<div className='flex items-center gap-3'>
								<Pagination
									count={totalPages}
									page={currentPage}
									onChange={handlePageChange}
									color='primary'
									size='small'
									showFirstButton
									showLastButton
								/>
								<span className='text-sm text-gray-600'>
									{visibleMachines.length > 0
										? `${(currentPage - 1) * machinesPerPage + 1}-${Math.min(
												currentPage * machinesPerPage,
												visibleMachines.length,
											)} of ${visibleMachines.length}`
										: '0 of 0'}
								</span>
							</div>
						)}
					</div>
					<div className='flex items-center gap-3'>
						{selectedMOs.size > 0 ? (
							<>
								<AddToMachineButton
									selectedMOs={selectedMOs}
									scheduledMOs={visibleMOs.map((item) => item.mo)}
									machines={editableMachines ?? visibleMachines}
									onConfirm={onMoveMOsToMachine}
									disabled={!shuffleMode}
								/>
								<MoveToUnscheduledButton
									selectedMOs={selectedMOs}
									scheduledMOs={visibleMOs.map((item) => item.mo)}
									onConfirm={onMoveMOsToUnscheduled}
									disabled={!shuffleMode}
								/>
								{onClearSelection && (
									<Tooltip title='Clear Selection' arrow>
										<span>
											<Button
												variant='outlined'
												size='small'
												onClick={onClearSelection}
												sx={{
													color: 'text.secondary',
													borderColor: 'divider',
													textTransform: 'none',
													'&:hover': {
														backgroundColor: 'action.hover',
														borderColor: 'divider',
													},
												}}
											>
												Clear Selection
											</Button>
										</span>
									</Tooltip>
								)}
							</>
						) : (
							<>
								{onScheduledSearchChange && (
									<TextField
										placeholder='Search scheduled MOs...'
										value={scheduledSearch}
										onChange={(e) => onScheduledSearchChange(e.target.value)}
										size='small'
										slotProps={{
											input: {
												startAdornment: (
													<InputAdornment position='start'>
														<Search size={18} style={{ color: '#9e9e9e' }} />
													</InputAdornment>
												),
											},
										}}
										sx={{
											width: 250,
											'& .MuiOutlinedInput-root': {
												backgroundColor: 'white',
											},
										}}
									/>
								)}
								<ZoomSlider
									value={zoomLevel}
									onChange={onZoomChange}
									onDragStart={onZoomDragStart}
									onDragEnd={onZoomDragEnd}
									min={0}
									max={100}
									step={1}
								/>

								{isNew ? (
									<div className='flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200'>
										{(
											[
												{ v: 'hourly', label: 'Hours' },
												{ v: 'day', label: 'Day' },
												{ v: 'month', label: 'Month' },
											] as const
										).map((opt) => {
											const active = viewMode === opt.v;
											return (
												<button
													key={opt.v}
													type='button'
													onClick={() => onViewModeChange(opt.v)}
													className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
														active
															? 'bg-white text-indigo-700 shadow-sm'
															: 'text-slate-600 hover:text-slate-900'
													}`}
													aria-pressed={active}
												>
													{opt.label}
												</button>
											);
										})}
									</div>
								) : (
									<FormControl size='small' sx={{ minWidth: 150 }}>
										<InputLabel>View Mode</InputLabel>
										<Select
											value={viewMode}
											label='View Mode'
											onChange={(e) => onViewModeChange(e.target.value)}
											sx={{ bgcolor: 'white' }}
											MenuProps={{
												PaperProps: {
													sx: {
														bgcolor: 'white',
													},
												},
											}}
										>
											<MenuItem value='hourly'>Hourly View</MenuItem>
											<MenuItem value='day'>Day View</MenuItem>
											<MenuItem value='month'>Month View</MenuItem>
										</Select>
									</FormControl>
								)}
							</>
						)}
					</div>
				</div>
			</div>

			<div
				className='flex-1 overflow-auto'
				ref={ganttRef}
				style={{ minHeight: 0, position: 'relative', zIndex: 1 }}
			>
				{/* P3: cursor-following drop insertion line — shown only during an in-Gantt drag,
				    positioned via refs (see the mousemove handler). Fixed to the viewport so it
				    needs no scroll-origin math. */}
				<div
					ref={dropLineRef}
					style={{
						position: 'fixed',
						width: '2px',
						background: '#2563eb',
						boxShadow: '0 0 6px rgba(37, 99, 235, 0.7)',
						zIndex: 1000,
						display: 'none',
						pointerEvents: 'none',
					}}
				/>
				{/* Current time line - spans entire scrollable area, above everything */}
				{currentTimePosition !== null && (
					<Tooltip
						title={
							<div>
								<div>
									<strong>Current Time:</strong>
								</div>
								<div>
									{currentTime.toLocaleDateString('en-US', {
										weekday: 'long',
										year: 'numeric',
										month: 'long',
										day: 'numeric',
									})}
								</div>
								<div>
									<LiveClock />
								</div>
							</div>
						}
						arrow
						placement='top'
					>
						<div
							className='absolute w-0.5 bg-red-500 cursor-pointer hover:bg-red-600 transition-colors pointer-events-auto'
							style={{
								left: `${currentTimePosition + 128}px`, // 128px is the machine column width
								top: 0,
								bottom: 0,
								zIndex: 200,
								pointerEvents: 'auto',
							}}
						>
							<div
								className='absolute top-0 left-1/2 transform -translate-x-1/2 text-xs font-semibold text-red-600 whitespace-nowrap bg-white px-1 rounded shadow-sm'
								style={{ zIndex: 201 }}
							>
								<LiveClock />
							</div>
						</div>
					</Tooltip>
				)}
				{/* Empty state message - positioned relative to viewport */}
				{paginatedMachines.length === 0 && emptyStateLeft > 0 && (
					<div
						style={{
							position: 'sticky',
							left: `${emptyStateLeft}px`,
							top: '50%',
							transform: 'translate(-50%, -50%)',
							width: 'fit-content',
							pointerEvents: 'none',
							zIndex: 10,
						}}
					>
						<div className='text-center' style={{ pointerEvents: 'auto' }}>
							<p className='text-gray-500 text-lg font-medium'>No matching results</p>
							<p className='text-gray-400 text-sm mt-2'>
								Try adjusting your filters to see more machines
							</p>
						</div>
					</div>
				)}
				<div className='min-w-max' ref={timelineContainerRef}>
					{isNew && viewMode !== 'hourly' && monthGroups.length > 0 && (
						<div
							className='flex bg-white sticky top-0 z-[51] shadow-sm relative'
							style={{ borderBottom: '1px solid rgb(226, 232, 240)' }}
						>
							<div
								className='w-32 sticky left-0 z-[56] bg-white shadow-md'
								style={{ borderRight: '1px solid rgba(0, 0, 0, 0.06)' }}
							/>
							{monthGroups.map((g, gi) => (
								<div
									key={`mg-${gi}`}
									className='flex items-center px-3 text-[11px] font-semibold uppercase tracking-wide text-slate-600 border-r border-slate-100'
									style={{
										width: `${g.count * effectiveColumnWidth}px`,
										minWidth: `${g.count * effectiveColumnWidth}px`,
										height: 24,
										background:
											gi % 2 === 0
												? 'linear-gradient(180deg, #F8FAFC 0%, #FFFFFF 100%)'
												: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%)',
									}}
								>
									{g.label}
								</div>
							))}
						</div>
					)}
					<div
						className='flex bg-gray-50 sticky z-50 shadow-sm relative'
						style={{
							borderBottom: '2px solid rgb(209, 213, 219)',
							top: isNew && viewMode !== 'hourly' && monthGroups.length > 0 ? 24 : 0,
						}}
					>
						<div className='w-32 px-2 py-2 font-medium text-sm border-r bg-gray-50 sticky left-0 z-[55] shadow-md flex items-center justify-between'>
							<span>Machine</span>
							<Tooltip title={machineSortActionLabel} arrow>
								<IconButton
									size='small'
									onClick={handleMachineCapacitySortClick}
									sx={{
										p: 0.25,
										color: '#000',
										backgroundColor: '#fff',
										border: '1px solid rgba(0, 0, 0, 0.25)',
										'&:hover': {
											backgroundColor: '#f3f4f6',
										},
									}}
									aria-label='Sort machines by capacity'
								>
									<ArrowDownUp size={14} color='#000' />
								</IconButton>
							</Tooltip>
						</div>
						{viewMode === 'hourly' && hourRange.length > 0
							? // Render hourly columns
								hourRange.map((hourDate, i) => {
									const hourLabel = hourDate.toLocaleTimeString('en-US', {
										hour: 'numeric',
										hour12: true,
									});
									const dayLabel = hourDate.toLocaleDateString('en-US', {
										month: 'short',
										day: 'numeric',
									});
									// Show day label only for the first hour of each day (hour 0)
									const showDayLabel = hourDate.getHours() === 0;

									// Check if this hour column is before current time
									const columnEndTime = new Date(hourDate);
									columnEndTime.setMinutes(59, 59, 999);
									const isPast = currentTimePosition !== null && columnEndTime < currentTime;

									return (
										<div
											key={i}
											className='px-0 py-2 text-xs border-r flex-shrink-0 bg-gray-50 relative'
											style={{
												width: `${effectiveColumnWidth}px`,
												filter: isPast ? 'blur(2px)' : 'none',
												opacity: isPast ? 0.5 : 1,
											}}
										>
											{showDayLabel ? (
												<div
													className='font-semibold text-[10px] absolute'
													style={{
														left: '-15px',
														top: '50%',
														transform: 'translateY(-50%)',
														backgroundColor: 'rgba(255, 255, 255, 0.9)',
														backdropFilter: 'blur(4px)',
														padding: '2px 4px',
														borderRadius: '2px',
														zIndex: 10,
													}}
												>
													{dayLabel}
												</div>
											) : (
												<div
													className='text-[10px] absolute'
													style={{
														left: '-15px',
														top: '50%',
														transform: 'translateY(-50%)',
														backgroundColor: 'rgba(255, 255, 255, 0.9)',
														backdropFilter: 'blur(4px)',
														padding: '2px 4px',
														borderRadius: '2px',
														zIndex: 10,
													}}
												>
													{hourLabel}
												</div>
											)}
										</div>
									);
								})
							: // Render daily columns for day and month views
								dateRange.map((currentDate, i) => {
									const baseDayLabel = isNew
										? currentDate.toLocaleDateString('en-US', {
												weekday: 'short',
												day: 'numeric',
											})
										: currentDate.toLocaleDateString('en-US', {
												month: 'short',
												day: 'numeric',
												weekday: 'short',
											});

									// Check if this date column is before current time
									const columnEndTime = new Date(currentDate);
									columnEndTime.setHours(23, 59, 59, 999);
									const isPast = currentTimePosition !== null && columnEndTime < currentTime;
									const dow = currentDate.getDay();
									const isWeekend = dow === 0 || dow === 6;
									const isTodayCol =
										currentTime.toDateString() === currentDate.toDateString();
									const dayLabel =
										isNew && isTodayCol ? `${baseDayLabel} (Today)` : baseDayLabel;
									return (
										<div
											key={i}
											className={`px-2 py-2 text-xs text-center border-r flex-shrink-0 ${
												isNew
													? isWeekend
														? 'bg-slate-50 text-slate-500'
														: 'bg-white text-slate-700'
													: 'bg-gray-50'
											}`}
											style={{
												width: `${effectiveColumnWidth}px`,
												filter: !isNew && isPast ? 'blur(2px)' : 'none',
												opacity: isPast ? (isNew ? 0.55 : 0.5) : 1,
												fontWeight: isNew && isTodayCol ? 700 : undefined,
												color: isNew && isTodayCol ? '#DC2626' : undefined,
												borderBottom: isNew && isTodayCol ? '2px solid #DC2626' : undefined,
											}}
										>
											{dayLabel}
										</div>
									);
								})}
					</div>

					{paginatedMachines.length > 0 &&
						paginatedMachines.map((machine, mIdx) => {
							const machineMoData = machineMOsMap.get(machine.id);
							const machineMOs = machineMoData?.mos ?? [];
							const localVisibleMOs = machineMoData ? getVisibleMOs(machineMoData, machine.id) : [];
							// Multi-user: in Edit Mode, machines outside the current planner's scope are
							// read-only. We grey them out, disable Pangea drag/drop, and rely on the parent
							// handleDrop to reject native HTML5 drops with a toast.
							const isMachineEditable = canEditMachineInSite(machine.id);
							const isOwnedByOther = !isMachineEditable;
							const isLockedByOwnership = shuffleMode && isOwnedByOther;

							// Series group header (new design only) — emitted when this machine is the
							// first of its series in the paginated list.
							const seriesKey = isNew
								? `${machine.id.charAt(0)}${machine.id.charAt(1) || ''}xx`
								: '';
							const prevSeriesKey =
								isNew && mIdx > 0
									? `${paginatedMachines[mIdx - 1].id.charAt(0)}${paginatedMachines[mIdx - 1].id.charAt(1) || ''}xx`
									: '';
							const isFirstInSeries = isNew && seriesKey !== prevSeriesKey;
							const isCollapsed = isNew && collapsedSeries.has(seriesKey);
							const seriesMachines = isNew
								? paginatedMachines.filter(
										(m) => `${m.id.charAt(0)}${m.id.charAt(1) || ''}xx` === seriesKey,
									)
								: [];
							const seriesCapacity = seriesMachines.reduce(
								(sum, m) => sum + (machineRemainingCapacityMap.get(m.id) ?? 0),
								0,
							);

							const groupHeader = isFirstInSeries && (
								<div
									key={`group-${seriesKey}`}
									className='flex bg-slate-50 hover:bg-slate-100 cursor-pointer'
									onClick={() => toggleSeriesCollapse(seriesKey)}
									style={{
										borderTop: '1px solid rgba(15, 23, 42, 0.06)',
										borderBottom: '1px solid rgba(15, 23, 42, 0.06)',
									}}
								>
									<div
										className='w-32 sticky left-0 z-[40] bg-slate-50 px-3 flex items-center gap-2 shadow-sm'
										style={{ height: 26 }}
									>
										<ChevronDown
											size={12}
											className={`text-slate-500 transition-transform ${
												isCollapsed ? '-rotate-90' : ''
											}`}
										/>
										<span className='text-[11px] font-bold text-slate-700'>{seriesKey}</span>
										<span className='text-[10px] text-slate-500 ml-auto'>
											{seriesMachines.length}
										</span>
									</div>
									<div
										className='flex items-center px-3 text-[10px] text-slate-500'
										style={{ height: 26 }}
									>
										{seriesCapacity > 0 ? `${seriesCapacity}d capacity` : ''}
									</div>
								</div>
							);

							if (isCollapsed) {
								return <React.Fragment key={machine.id}>{groupHeader}</React.Fragment>;
							}

							return (
								<React.Fragment key={machine.id}>
									{groupHeader}
								<div
									className={`flex border-b hover:bg-gray-50 relative ${
										isLockedByOwnership ? 'bg-gray-100' : ''
									}`}
									onDrop={(e) => {
										const timelineContainer = e.currentTarget.querySelector(
											'.timeline-container',
										) as HTMLDivElement;
										// Remove visual feedback on drop
										e.currentTarget.classList.remove('bg-blue-50');
										onDrop(e, machine.id, timelineContainer);
									}}
									onDragOver={(e) => {
										const timelineContainer = e.currentTarget.querySelector(
											'.timeline-container',
										) as HTMLDivElement;
										onDragOver(e, machine.id, timelineContainer);
									}}
									onDragEnter={(e) => {
										// Add visual feedback when dragging over machine row (for queue MOs)
										if (e.dataTransfer.types.length > 0) {
											e.currentTarget.classList.add('bg-blue-50');
										}
									}}
									onDragLeave={(e) => {
										// Only remove if we're actually leaving the element (not just moving to a child)
										const rect = e.currentTarget.getBoundingClientRect();
										const x = e.clientX;
										const y = e.clientY;
										if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
											e.currentTarget.classList.remove('bg-blue-50');
										}
									}}
									onDragEnd={(e) => {
										// Clear visual feedback on drag end
										e.currentTarget.classList.remove('bg-blue-50');
									}}
								>
									<div
										className='w-32 px-4 py-3 border-r sticky left-0 z-[45] shadow-md flex items-center'
										style={{
											height: `${ROW_HEIGHT}px`,
											backgroundColor: isOwnedByOther
												? '#F8FAFC'
												: isNew
													? '#FFFFFF'
													: getMachineConfigColor(machine.config),
											borderRight: '1px solid rgba(0, 0, 0, 0.12)',
											borderLeft: isNew
												? `4px solid ${getMachineConfigColor(machine.config)}`
												: undefined,
										}}
									>
										<div className='flex items-center gap-2'>
											{(machine.locked || isOwnedByOther) && (
												<Lock
													size={14}
													className={isOwnedByOther ? 'text-amber-600' : ''}
												/>
											)}
											<div>
												<div className='font-mono text-sm font-bold'>{machine.id}</div>
												<div className='text-xs text-gray-600'>
													Config: {machine.config || 'N/A'}
												</div>
												<div className='text-xs text-gray-500'>{machine.facility}</div>
												<div className='text-[9px] text-gray-600 font-medium italic'>
													(Capacity:{' '}
													{machineRemainingCapacityMap.has(machine.id)
														? `${machineRemainingCapacityMap.get(machine.id)} days`
														: 'N/A'}
													)
												</div>
												{isOwnedByOther && (
													<div className='text-[10px] text-amber-700 font-semibold uppercase tracking-wide mt-0.5'>
														Read only
													</div>
												)}
											</div>
										</div>
									</div>

									<Droppable
										droppableId={machine.id}
										direction='horizontal'
										isDropDisabled={isLockedByOwnership}
									>
										{(provided, snapshot) => (
											<div
												ref={provided.innerRef}
												{...provided.droppableProps}
												className='relative overflow-hidden timeline-container'
												data-machine-id={machine.id}
												style={{
													height: `${ROW_HEIGHT}px`,
													width:
														viewMode === 'hourly' && hourRange.length > 0
															? `${hourRange.length * effectiveColumnWidth}px`
															: `${numDays * effectiveColumnWidth}px`,
													minWidth:
														viewMode === 'hourly' && hourRange.length > 0
															? `${hourRange.length * effectiveColumnWidth}px`
															: `${numDays * effectiveColumnWidth}px`,
													backgroundColor: snapshot.isDraggingOver
														? 'rgba(59, 130, 246, 0.1)'
														: 'transparent',
													transition: 'background-color 0.3s ease',
													opacity: isLockedByOwnership ? 0.55 : 1,
													cursor: isLockedByOwnership ? 'not-allowed' : 'auto',
												}}
											>
												{currentTimePosition !== null && (
													<Tooltip
														title={
															<div>
																<div>
																	<strong>Current Time:</strong>
																</div>
																<div>
																	{currentTime.toLocaleDateString('en-US', {
																		weekday: 'long',
																		year: 'numeric',
																		month: 'long',
																		day: 'numeric',
																	})}
																</div>
																<div>
																	{currentTime.toLocaleTimeString('en-US', {
																		hour: '2-digit',
																		minute: '2-digit',
																		second: '2-digit',
																		hour12: false,
																	})}
																</div>
															</div>
														}
														arrow
														placement='top'
													>
														<div
															className='absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 cursor-pointer hover:bg-red-600 transition-colors'
															style={{
																left: `${currentTimePosition}px`,
															}}
														></div>
													</Tooltip>
												)}
												{viewMode === 'hourly' && hourRange.length > 0
													? // Render hourly grid lines
														hourRange.map((hourDate, i) => {
															const columnEndTime = new Date(hourDate);
															columnEndTime.setMinutes(59, 59, 999);
															const isPast =
																currentTimePosition !== null &&
																columnEndTime < currentTime;
															return (
																<div
																	key={i}
																	className='absolute h-full border-r border-gray-100'
																	style={{
																		left: `${i * effectiveColumnWidth}px`,
																		width: `${effectiveColumnWidth}px`,
																		filter: isPast ? 'blur(2px)' : 'none',
																		opacity: isPast ? 0.5 : 1,
																	}}
																></div>
															);
														})
													: // Render daily grid lines
														dateRange.map((_, i) => {
															// Check if this date column is before current time
															const columnDate = dateRange[i];
															const columnEndTime = new Date(columnDate);
															columnEndTime.setHours(23, 59, 59, 999);
															const isPast =
																currentTimePosition !== null &&
																columnEndTime < currentTime;
															const dow = columnDate.getDay();
															const isWeekend = dow === 0 || dow === 6;
															return (
																<div
																	key={i}
																	className='absolute h-full border-r border-gray-100'
																	style={{
																		left: `${i * effectiveColumnWidth}px`,
																		width: `${effectiveColumnWidth}px`,
																		filter: !isNew && isPast ? 'blur(2px)' : 'none',
																		opacity: isPast ? (isNew ? 0.85 : 0.5) : 1,
																		backgroundColor:
																			isNew && isWeekend
																				? 'rgba(241, 245, 249, 0.6)'
																				: 'transparent',
																	}}
																></div>
															);
														})}

												{!isZoomDragging &&
													localVisibleMOs.map((item, index) => {
														const mo = item.mo;
														const isDragging = Boolean(
															draggedItem &&
															draggedItem.machineId === machine.id &&
															draggedItem.index === index,
														);

														// Calculate adjusted position during drag for same-machine drags or queue drags
														let adjustedMO = mo;

														// Handle queue drag (dragging from unscheduled section)
														if (
															draggedQueueMO &&
															queueDragPosition &&
															queueDragPosition.machineId === machine.id
														) {
															const newMODuration =
																draggedQueueMO.estimatedDuration * 60 * 60 * 1000;
															const dropDate = queueDragPosition.dropDate;

															// Find where the new MO would be placed
															const leftMO = machineMOs
																.filter((m) => m.endTime <= dropDate)
																.sort(
																	(a, b) => b.endTime.getTime() - a.endTime.getTime(),
																)[0];

															const rightMO = machineMOs
																.filter((m) => m.startTime > dropDate)
																.sort(
																	(a, b) =>
																		a.startTime.getTime() - b.startTime.getTime(),
																)[0];

															let newMOStartTime: Date;
															if (leftMO) {
																newMOStartTime = new Date(leftMO.endTime);
															} else {
																newMOStartTime = new Date(dropDate);
																newMOStartTime.setHours(6, 0, 0, 0);
															}

															const newMOEndTime = new Date(
																newMOStartTime.getTime() + newMODuration,
															);

															// Check if this MO would be affected (shifted right)
															if (rightMO && newMOEndTime > rightMO.startTime) {
																// This MO needs to be shifted right
																const shiftAmount =
																	newMOEndTime.getTime() -
																	rightMO.startTime.getTime();
																if (mo.startTime >= rightMO.startTime) {
																	const newStart = new Date(
																		mo.startTime.getTime() + shiftAmount,
																	);
																	const duration =
																		mo.endTime.getTime() - mo.startTime.getTime();
																	adjustedMO = {
																		...mo,
																		startTime: newStart,
																		endTime: new Date(
																			newStart.getTime() + duration,
																		),
																	};
																}
															}
														} else if (
															draggedItem &&
															dragDestination &&
															draggedItem.machineId === machine.id &&
															dragDestination.droppableId === machine.id
														) {
															// Same machine drag - calculate adjusted positions
															const sourceIndex = draggedItem.index;
															const destIndex = dragDestination.index;
															const draggedMO = machineMOs[sourceIndex];

															if (draggedMO) {
																// Calculate what the positions would be after the drag
																// Remove dragged MO, insert at destination, pack tightly
																const moListWithoutDragged: ScheduledMO[] = [];
																for (let i = 0; i < machineMOs.length; i++) {
																	if (i !== sourceIndex) {
																		moListWithoutDragged.push(machineMOs[i]);
																	}
																}

																const adjustedDestIndex =
																	sourceIndex < destIndex ? destIndex - 1 : destIndex;
																const moListWithInserted: ScheduledMO[] = [
																	...moListWithoutDragged,
																];
																moListWithInserted.splice(
																	adjustedDestIndex,
																	0,
																	draggedMO,
																);

																// Find this MO's new index in the adjusted list
																const newIndex = moListWithInserted.findIndex(
																	(m) => m.id === mo.id,
																);

																if (newIndex >= 0) {
																	// Pack tightly starting from first MO's original start time
																	const firstMOOriginalStartTime =
																		machineMOs[0].startTime;
																	let currentTime = new Date(
																		firstMOOriginalStartTime,
																	);

																	for (let i = 0; i <= newIndex; i++) {
																		const currentMO = moListWithInserted[i];
																		const duration =
																			currentMO.endTime.getTime() -
																			currentMO.startTime.getTime();

																		if (i === 0) {
																			currentTime = new Date(
																				firstMOOriginalStartTime.getTime() +
																					duration,
																			);
																		} else if (i === newIndex) {
																			// This is the MO we're rendering
																			adjustedMO = {
																				...mo,
																				startTime: new Date(currentTime),
																				endTime: new Date(
																					currentTime.getTime() + duration,
																				),
																			};
																			break;
																		} else {
																			currentTime = new Date(
																				currentTime.getTime() + duration,
																			);
																		}
																	}
																}
															}
														}

														// Calculate position and width based on view mode
														let startOffset: number;
														let width: number;

														if (viewMode === 'hourly' && hourRange.length > 0) {
															// For hourly view, calculate based on exact time differences
															// Calculate start offset from exact start time relative to timeline start
															const timeDiff =
																adjustedMO.startTime.getTime() -
																timelineStart.getTime();
															const hoursDiff = timeDiff / (1000 * 60 * 60);
															startOffset = hoursDiff * effectiveColumnWidth;

															// Calculate width based on exact duration in hours
															const durationHours =
																(adjustedMO.endTime.getTime() -
																	adjustedMO.startTime.getTime()) /
																(1000 * 60 * 60);
															width = durationHours * effectiveColumnWidth;
														} else {
															// For day and month views, calculate based on exact time differences
															const timeDiff =
																adjustedMO.startTime.getTime() -
																timelineStart.getTime();
															const daysDiff = timeDiff / (1000 * 60 * 60 * 24);
															startOffset = daysDiff * effectiveColumnWidth;

															const durationDays =
																(adjustedMO.endTime.getTime() -
																	adjustedMO.startTime.getTime()) /
																(1000 * 60 * 60 * 24);
															width = durationDays * effectiveColumnWidth;
														}

														const isPrinted = Boolean(adjustedMO.printed);

														// Check if MO is in the past (before current time)
														const isPast =
															currentTimePosition !== null &&
															adjustedMO.endTime < currentTime;

														// Clamp left position to 0 to prevent overflow over machine column
														const clampedLeft = Math.max(0, startOffset);
														const clampedWidth =
															startOffset < 0 ? width + startOffset : width;

														// Don't render if block is completely before the timeline, after the timeline, or width is invalid
														const totalTimelineWidth =
															viewMode === 'hourly' && hourRange.length > 0
																? hourRange.length * effectiveColumnWidth
																: numDays * effectiveColumnWidth;

														if (
															clampedWidth <= 0 ||
															startOffset + width <= 0 ||
															startOffset >= totalTimelineWidth
														) {
															return null;
														}

														// Perf (Phase 2): in view mode skip the Draggable wrapper entirely (see STUB_DRAGGABLE_*).
														if (!shuffleMode) {
															return (
																<MOBlock
																	key={mo.id}
																	mo={adjustedMO}
																	provided={STUB_DRAGGABLE_PROVIDED}
																	snapshot={STUB_DRAGGABLE_SNAPSHOT}
																	isCurrentlyDragging={false}
																	isDragging={isDragging}
																	isPrinted={isPrinted}
																	isPast={isPast}
																	selectedMO={selectedMO}
																	selectedMOs={selectedMOs}
																	clampedLeft={clampedLeft}
																	clampedWidth={clampedWidth}
																	effectiveColumnWidth={effectiveColumnWidth}
																	numDays={numDays}
																	pulseAnimation={pulseAnimation}
																	shuffleMode={shuffleMode}
																	isQueueDragging={false}
																	orderedVisibleIds={orderedVisibleMoIds}
																	filterHidden={false}
																	designVariant={designVariant}
																	blockHeight={BLOCK_HEIGHT}
																	downtimeHeight={DOWNTIME_HEIGHT}
																	blockTop={BLOCK_TOP}
																	pendingClaim={pendingClaimMOIds?.has(mo.id) ?? false}
																	onMOClick={onMOClick}
																	onMOCheckboxToggle={onMOCheckboxToggle}
																	formatDate={formatDate}
																/>
															);
														}
														return (
															<Draggable
																key={mo.id}
																draggableId={mo.id}
																index={index}
																isDragDisabled={
																	!shuffleMode ||
																	mo.locked ||
																	isPast ||
																	isDowntimeOrChangeover(mo.event_type) ||
																	selectedMOs.size > 0 || // Disable drag when multiple MOs are selected
																		isLockedByOwnership // Disable drag on machines outside this planner's scope
																}
															>
																{(provided, snapshot) => {
																	const isCurrentlyDragging = snapshot.isDragging;

																	// Check if any MO is being dragged (either from queue or within GanttChart)
																	const isAnyDragging = Boolean(
																		(draggedQueueMO && queueDragPosition) ||
																		(draggedItem && dragDestination),
																	);

																	return (
																		<MOBlock
																			mo={adjustedMO}
																			provided={provided}
																			snapshot={snapshot}
																			isCurrentlyDragging={isCurrentlyDragging}
																			isDragging={isDragging}
																			isPrinted={isPrinted}
																			isPast={isPast}
																			selectedMO={selectedMO}
																			selectedMOs={selectedMOs}
																			clampedLeft={clampedLeft}
																			clampedWidth={clampedWidth}
																			effectiveColumnWidth={effectiveColumnWidth}
																			numDays={numDays}
																			pulseAnimation={pulseAnimation}
																			shuffleMode={shuffleMode}
																			isQueueDragging={isAnyDragging}
																			orderedVisibleIds={orderedVisibleMoIds}
																			filterHidden={false}
																			designVariant={designVariant}
																			blockHeight={BLOCK_HEIGHT}
																			downtimeHeight={DOWNTIME_HEIGHT}
																			blockTop={BLOCK_TOP}
																			pendingClaim={pendingClaimMOIds?.has(mo.id) ?? false}
																			onMOClick={onMOClick}
																			onMOCheckboxToggle={onMOCheckboxToggle}
																			formatDate={formatDate}
																		/>
																	);
																}}
															</Draggable>
														);
													})}

												{/* Visual preview of dragging queue MO */}
												{draggedQueueMO &&
													queueDragPosition &&
													queueDragPosition.machineId === machine.id &&
													(() => {
														const dropDate = queueDragPosition.dropDate;
														const newMODuration =
															draggedQueueMO.estimatedDuration * 60 * 60 * 1000; // Convert hours to milliseconds

														// Use all MOs for drag preview calculations (not just visible ones)
														const allMachineMOsForPreview = machineMoData?.mos ?? [];

														// Find where the new MO would be placed
														const leftMO = allMachineMOsForPreview
															.filter((m) => m.endTime <= dropDate)
															.sort(
																(a, b) => b.endTime.getTime() - a.endTime.getTime(),
															)[0];

														let newMOStartTime: Date;
														if (leftMO) {
															newMOStartTime = new Date(leftMO.endTime);
														} else {
															newMOStartTime = new Date(dropDate);
															newMOStartTime.setHours(6, 0, 0, 0);
														}

														const newMOEndTime = new Date(
															newMOStartTime.getTime() + newMODuration,
														);

														// Calculate position and width based on view mode
														let startOffset: number;
														let width: number;

														if (viewMode === 'hourly' && hourRange.length > 0) {
															// For hourly view, calculate based on exact time differences
															const timeDiff =
																newMOStartTime.getTime() - timelineStart.getTime();
															const hoursDiff = timeDiff / (1000 * 60 * 60);
															startOffset = hoursDiff * effectiveColumnWidth;

															// Calculate width based on exact duration in hours
															const durationHours =
																(newMOEndTime.getTime() - newMOStartTime.getTime()) /
																(1000 * 60 * 60);
															width = durationHours * effectiveColumnWidth;
														} else {
															// For day and month views, calculate based on exact time differences
															const timeDiff =
																newMOStartTime.getTime() - timelineStart.getTime();
															const daysDiff = timeDiff / (1000 * 60 * 60 * 24);
															startOffset = daysDiff * effectiveColumnWidth;

															const durationDays =
																(newMOEndTime.getTime() - newMOStartTime.getTime()) /
																(1000 * 60 * 60 * 24);
															width = durationDays * effectiveColumnWidth;
														}

														// Clamp left position to 0
														const clampedLeft = Math.max(0, startOffset);
														const clampedWidth =
															startOffset < 0 ? width + startOffset : width;

														// Don't render if width is invalid
														if (clampedWidth <= 0) {
															return null;
														}

														// Check if preview would overlap with any downtime/changeover MOs
														// These are hidden/blurred during shuffle mode, so we shouldn't show preview over them
														const downtimeMOs = allMachineMOsForPreview.filter((m) =>
															isDowntimeOrChangeover(m.event_type),
														);
														const wouldOverlapWithDowntime = downtimeMOs.some((mo) => {
															return (
																mo.startTime < newMOEndTime &&
																mo.endTime > newMOStartTime
															);
														});

														// Don't render preview if it would overlap with downtime/changeover MOs
														if (wouldOverlapWithDowntime) {
															return null;
														}

														// Check if preview would overlap with any scheduled MOs
														const wouldOverlap = allMachineMOsForPreview.some(
															(mo: ScheduledMO) => {
																return (
																	mo.startTime < newMOEndTime &&
																	mo.endTime > newMOStartTime
																);
															},
														);

														const { color: blockColor } = getEventTypeColorAndLabel(
															undefined,
															draggedQueueMO.sku,
														);
														const borderColor = getBorderColor(
															undefined,
															draggedQueueMO.priority,
														);

														return (
															<div
																key='dragging-queue-mo-preview'
																style={{
																	position: 'absolute',
																	top: 4,
																	left: `${clampedLeft}px`,
																	width: `${Math.max(clampedWidth, 4)}px`,
																	height: 96,
																	backgroundColor: blockColor,
																	borderLeft: `4px solid ${borderColor}`,
																	borderRadius: 4,
																	opacity: 0.5, // Lower opacity so scheduled MOs are more visible
																	pointerEvents: 'none',
																	boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
																	display: 'flex',
																	flexDirection: 'column',
																	justifyContent: 'center',
																	padding: '4px 8px',
																	zIndex: 1, // Lower z-index so scheduled MOs render on top
																	border: wouldOverlap
																		? '2px dashed rgba(255, 0, 0, 0.5)'
																		: 'none', // Show dashed border if would overlap
																}}
															>
																<div
																	style={{
																		color: 'white',
																		fontSize: '0.75rem',
																		fontWeight: 500,
																		overflow: 'hidden',
																		textOverflow: 'ellipsis',
																		whiteSpace: 'nowrap',
																	}}
																>
																	{draggedQueueMO.id}
																</div>
																<div
																	style={{
																		color: 'white',
																		fontSize: '0.75rem',
																		opacity: 0.9,
																		overflow: 'hidden',
																		textOverflow: 'ellipsis',
																		whiteSpace: 'nowrap',
																	}}
																>
																	{draggedQueueMO.sku}
																</div>
															</div>
														);
													})()}

												{provided.placeholder}
											</div>
										)}
									</Droppable>
								</div>
								</React.Fragment>
							);
						})}
				</div>
			</div>
		</div>
	);
};

export default React.memo(GanttChart);
