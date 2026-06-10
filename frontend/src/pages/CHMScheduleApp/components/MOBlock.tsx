import React, { useMemo, useCallback } from 'react';
import { Box, Checkbox } from '@mui/material';
import { DraggableProvided, DraggableStateSnapshot } from '@hello-pangea/dnd';
import { Lock, Printer } from 'lucide-react';
import { ScheduledMO } from '../types';
import { getBorderColor, getMoMonthName, isDowntimeOrChangeover as checkIsDowntimeOrChangeover } from '../utils';
import MOTooltip from './MOTooltip';

interface MOBlockProps {
	mo: ScheduledMO;
	provided: DraggableProvided;
	snapshot: DraggableStateSnapshot;
	isCurrentlyDragging: boolean;
	isDragging: boolean;
	isPrinted: boolean;
	isPast: boolean;
	selectedMO: ScheduledMO | null;
	selectedMOs: Set<string>;
	clampedLeft: number;
	clampedWidth: number;
	effectiveColumnWidth: number;
	numDays: number;
	pulseAnimation: any;
	shuffleMode: boolean;
	isQueueDragging?: boolean;
	orderedVisibleIds?: string[];
	/** When true, MO is excluded by scheduled filters but still mounted (display: none) for layout stability. */
	filterHidden?: boolean;
	/** Visual variant — 'classic' is the legacy 5-line pill; 'new' is a single-line pill with category bar + signal states. */
	designVariant?: 'classic' | 'new';
	/** Pill height in px (used in 'new' variant; classic ignores). */
	blockHeight?: number;
	/** Downtime band height in px (used in 'new' variant; classic ignores). */
	downtimeHeight?: number;
	/** Top offset for the pill within the row container. */
	blockTop?: number;
	/** Layer 3: when true, the block has an in-flight claim acquire — renders an amber outline + pulse. */
	pendingClaim?: boolean;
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
	formatDate: (date: Date) => string;
}

const EMERALD_FOLD = '#10B981';
const EMERALD_BADGE_BG = '#ECFDF5';
const EMERALD_BADGE_TEXT = '#047857';
const EMERALD_BADGE_BORDER = '#A7F3D0';

/** Top-left corner fold + width-responsive badge marking a printed MO. */
const PrintedIndicator: React.FC<{ width: number }> = React.memo(({ width }) => {
	if (width < 40) return null;
	let badge: React.ReactNode = null;
	if (width >= 140) {
		badge = (
			<div
				style={{
					position: 'absolute',
					top: 4,
					right: 4,
					display: 'flex',
					alignItems: 'center',
					gap: 4,
					padding: '2px 6px',
					backgroundColor: EMERALD_BADGE_BG,
					border: `1px solid ${EMERALD_BADGE_BORDER}`,
					color: EMERALD_BADGE_TEXT,
					fontSize: '0.6rem',
					fontWeight: 700,
					letterSpacing: '0.05em',
					borderRadius: 999,
					lineHeight: 1,
					zIndex: 2,
				}}
				title='This MO has been printed for the shop floor'
			>
				<Printer size={10} strokeWidth={2.5} />
				PRINTED
			</div>
		);
	} else if (width >= 70) {
		badge = (
			<div
				style={{
					position: 'absolute',
					top: 4,
					right: 4,
					width: 20,
					height: 20,
					borderRadius: '50%',
					backgroundColor: EMERALD_BADGE_BG,
					border: `1px solid ${EMERALD_BADGE_BORDER}`,
					color: EMERALD_BADGE_TEXT,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					zIndex: 2,
				}}
				title='Printed'
			>
				<Printer size={11} strokeWidth={2.5} />
			</div>
		);
	} else {
		badge = (
			<div
				style={{
					position: 'absolute',
					top: 6,
					right: 6,
					width: 8,
					height: 8,
					borderRadius: '50%',
					backgroundColor: EMERALD_FOLD,
					boxShadow: '0 0 0 1.5px white',
					zIndex: 2,
				}}
				title='Printed'
			/>
		);
	}
	return badge;
});
PrintedIndicator.displayName = 'PrintedIndicator';

const MOBlock: React.FC<MOBlockProps> = ({
	mo,
	provided,
	snapshot,
	isCurrentlyDragging,
	isDragging,
	isPrinted,
	isPast,
	selectedMO,
	selectedMOs,
	clampedLeft,
	clampedWidth,
	effectiveColumnWidth,
	numDays,
	pulseAnimation,
	shuffleMode,
	isQueueDragging = false,
	orderedVisibleIds = [],
	filterHidden = false,
	designVariant = 'classic',
	blockHeight = 94,
	downtimeHeight = 26,
	blockTop = 6,
	pendingClaim = false,
	onMOClick,
	onMOCheckboxToggle,
	formatDate,
}) => {
	const isNew = designVariant === 'new';
	const isSelected = selectedMOs.has(mo.id);
	const disabled = mo.locked || isPast || !shuffleMode;

	const handleClick = useCallback(
		(e: React.MouseEvent) => {
			if (!disabled) {
				onMOClick(mo, e, {
					shiftKey: e.shiftKey,
					ctrlKey: e.ctrlKey,
					metaKey: e.metaKey,
					orderedVisibleIds,
				});
			}
		},
		[disabled, mo, onMOClick, orderedVisibleIds],
	);

	const handleCheckboxClick = useCallback(
		(e: React.MouseEvent) => {
			e.stopPropagation();
			if (!disabled) {
				onMOCheckboxToggle(mo.id, !isSelected, {
					shiftKey: e.shiftKey,
					ctrlKey: e.ctrlKey,
					metaKey: e.metaKey,
					orderedVisibleIds,
				});
			}
		},
		[disabled, mo.id, isSelected, onMOCheckboxToggle, orderedVisibleIds],
	);

	// Helper function to extract MO number from ID
	const extractMoNumber = useCallback((moId: string): string => {
		const match = moId.match(/\d+/);
		return match ? match[0] : moId;
	}, []);

	// Memoize MO number with "MO" prefix
	const moNumber = useMemo(() => {
		const rawMoNumber = mo.originalMo || extractMoNumber(mo.id);
		// Ensure it starts with "MO" prefix
		if (rawMoNumber.toUpperCase().startsWith('MO')) {
			return rawMoNumber;
		}
		return `MO${rawMoNumber}`;
	}, [mo.originalMo, mo.id, extractMoNumber]);

	// Release-month label from the batch column, not the scheduled date (CI-2447)
	const moMonthName = useMemo(() => {
		return getMoMonthName(mo.originalCsvRow, mo.startTime);
	}, [mo.originalCsvRow, mo.startTime]);

	const moMonth = useMemo(() => {
		return `Month: ${moMonthName}`;
	}, [moMonthName]);

	// Memoize legacy ID
	const legacyId = useMemo(() => {
		return mo.originalCsvRow?.legacy_id || '';
	}, [mo.originalCsvRow?.legacy_id]);

	// Memoize expensive calculations
	const isDowntimeOrChangeover = useMemo(() => checkIsDowntimeOrChangeover(mo.event_type), [mo.event_type]);
	const borderWidth = useMemo(() => (isDowntimeOrChangeover ? '6px' : '4px'), [isDowntimeOrChangeover]);
	const formattedEventType = useMemo(() => {
		return mo.event_type ? mo.event_type.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : null;
	}, [mo.event_type]);

	// Memoize color validation
	const safeBlockColor = useMemo(() => {
		const isValidColor = (color: string): boolean => {
			const hexColorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
			return hexColorRegex.test(color);
		};
		return mo.blockColor && isValidColor(mo.blockColor) ? mo.blockColor : '#808080';
	}, [mo.blockColor]);

	// NEW design — render downtime/changeover as a low-contrast diagonal-stripe band
	// instead of a sibling block. Stripes read as structural negative space, not work.
	if (isNew && isDowntimeOrChangeover) {
		const stripeColor =
			mo.event_type?.toLowerCase() === 'downtime'
				? 'rgba(15, 23, 42, 0.12)' // neutral slate for downtime
				: 'rgba(220, 38, 38, 0.18)'; // soft red for changeovers
		const downtimeBand = (
			<Box
				ref={provided.innerRef}
				{...(disabled || selectedMOs.size > 0 ? {} : provided.draggableProps)}
				{...(disabled || selectedMOs.size > 0 ? {} : provided.dragHandleProps)}
				onClick={handleClick}
				// Stable hooks for automated (E2E) tests — carry the MO identity, printed state,
				// release-month label, and machine so assertions don't depend on rendered pixels.
				data-testid='mo-block'
				data-mo={mo.originalMo ?? ''}
				data-mo-id={mo.id}
				data-printed={String(Boolean(mo.printed))}
				data-mo-month={moMonthName}
				data-machine={mo.machineId}
				data-event={mo.event_type ?? ''}
				data-past={String(isPast)}
				data-locked={String(Boolean(mo.locked))}
				data-start={mo.startTime instanceof Date ? mo.startTime.toISOString() : String(mo.startTime)}
				sx={{
					position: 'absolute',
					top: blockTop + (blockHeight - downtimeHeight) / 2,
					left: `${clampedLeft}px`,
					width: `${Math.max(clampedWidth, 4)}px`,
					height: downtimeHeight,
					display: filterHidden ? 'none' : 'block',
					backgroundImage: `repeating-linear-gradient(135deg, ${stripeColor}, ${stripeColor} 4px, transparent 4px, transparent 8px)`,
					backgroundColor: 'rgba(248, 250, 252, 0.55)',
					borderRadius: 2,
					border: '1px dashed rgba(15, 23, 42, 0.15)',
					cursor: disabled ? 'default' : 'pointer',
					opacity: snapshot.isDragging
						? 0.8
						: shuffleMode && !isQueueDragging
							? 0
							: isPast
								? 0.4
								: 1,
					visibility: shuffleMode && !isQueueDragging ? 'hidden' : 'visible',
					pointerEvents: shuffleMode ? 'none' : 'auto',
					filter: isPast ? 'blur(1px)' : 'none',
					zIndex: snapshot.isDragging ? 20 : 5,
					maxWidth: `${(numDays - clampedLeft / effectiveColumnWidth) * effectiveColumnWidth}px`,
				}}
			/>
		);
		if (shuffleMode) return downtimeBand;
		return (
			<MOTooltip
			key={`${mo.id}-${mo.machineId}-${mo.startTime.getTime()}`}
			mo={mo}
			isCurrentlyDragging={isCurrentlyDragging}
			isPast={isPast}
			formatDate={formatDate}
		>
				{downtimeBand}
			</MOTooltip>
		);
	}

	// NEW design — full multi-line card with neutral fill, colored left-edge category bar,
	// and signal states (selection / focus). Same content as classic; different styling.
	if (isNew) {
		const categoryColor = safeBlockColor; // SKU/event color carried only on the edge
		const isFocused = selectedMO?.id === mo.id;
		const newPill = (
			<Box
				ref={provided.innerRef}
				{...(disabled || selectedMOs.size > 0 ? {} : provided.draggableProps)}
				{...(disabled || selectedMOs.size > 0 ? {} : provided.dragHandleProps)}
				onClick={handleClick}
				// Stable hooks for automated (E2E) tests — carry the MO identity, printed state,
				// release-month label, and machine so assertions don't depend on rendered pixels.
				data-testid='mo-block'
				data-mo={mo.originalMo ?? ''}
				data-mo-id={mo.id}
				data-printed={String(Boolean(mo.printed))}
				data-mo-month={moMonthName}
				data-machine={mo.machineId}
				data-event={mo.event_type ?? ''}
				data-past={String(isPast)}
				data-locked={String(Boolean(mo.locked))}
				data-start={mo.startTime instanceof Date ? mo.startTime.toISOString() : String(mo.startTime)}
				sx={{
					position: 'absolute',
					top: blockTop,
					left: `${clampedLeft}px`,
					width: `${Math.max(clampedWidth, 4)}px`,
					height: blockHeight,
					display: filterHidden ? 'none' : 'flex',
					flexDirection: 'column',
					justifyContent: 'flex-start',
					backgroundColor: '#FFFFFF',
					borderRadius: 1.5,
					boxSizing: 'border-box',
					boxShadow: snapshot.isDragging
						? '0 6px 14px rgba(15, 23, 42, 0.25)'
						: pendingClaim
							? '0 0 0 2px #F59E0B, 0 1px 2px rgba(15, 23, 42, 0.08)'
							: isSelected
								? '0 0 0 2px #4F46E5, 0 1px 2px rgba(15, 23, 42, 0.08)'
								: isFocused
									? '0 0 0 1.5px #4F46E5, 0 1px 2px rgba(15, 23, 42, 0.08)'
									: '0 1px 2px rgba(15, 23, 42, 0.10)',
					border: '1px solid rgba(15, 23, 42, 0.08)',
					cursor: disabled ? 'not-allowed' : snapshot.isDragging ? 'grabbing' : 'grab',
					transition: 'box-shadow 0.15s ease, transform 0.15s ease',
					opacity: snapshot.isDragging ? 0.85 : isPast ? 0.55 : 1,
					filter: isPast ? 'grayscale(0.4)' : 'none',
					transform: snapshot.isDragging ? 'rotate(1deg)' : 'none',
					animation: isDragging && pulseAnimation ? `${pulseAnimation} 1.5s infinite` : 'none',
					maxWidth: `${(numDays - clampedLeft / effectiveColumnWidth) * effectiveColumnWidth}px`,
					zIndex: snapshot.isDragging ? 20 : 10,
					overflow: 'hidden',
					'&:hover': mo.locked
						? undefined
						: {
								boxShadow: '0 2px 6px rgba(15, 23, 42, 0.18)',
								transform: 'translateY(-1px)',
							},
					// Colored left edge carries the SKU/event category — replaces the saturated full fill.
					'&::before': {
						content: '""',
						position: 'absolute',
						left: 0,
						top: 0,
						bottom: 0,
						width: 6,
						backgroundColor: categoryColor,
						borderTopLeftRadius: 6,
						borderBottomLeftRadius: 6,
					},
				}}
			>
				{shuffleMode && clampedWidth > 40 && (
					<Checkbox
						checked={isSelected}
						onClick={handleCheckboxClick}
						size='small'
						sx={{
							position: 'absolute',
							top: 2,
							left: 10,
							padding: 0.5,
							color: 'rgba(15, 23, 42, 0.45)',
							zIndex: 1,
							'&.Mui-checked': { color: '#4F46E5' },
							'& .MuiSvgIcon-root': { fontSize: 16 },
						}}
					/>
				)}
				{clampedWidth > 30 && (
					<div
						style={{
							width: '100%',
							display: 'flex',
							flexDirection: 'column',
							paddingLeft: shuffleMode && clampedWidth > 40 ? '32px' : '14px',
							paddingTop: '6px',
							paddingBottom: '4px',
							paddingRight: '8px',
							lineHeight: 1.15,
						}}
					>
						{/* MO number — primary identifier */}
						<div
							className='truncate'
							style={{
								width: '100%',
								maxWidth: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								fontSize: '0.82rem',
								fontWeight: 700,
								color: '#0F172A',
							}}
							title={moNumber}
						>
							{moNumber}
						</div>
						{/* Pairs progress — own breathing room */}
						<div
							className='truncate'
							style={{
								width: '100%',
								maxWidth: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								fontSize: '0.72rem',
								fontWeight: 500,
								color: '#64748B',
								marginTop: '8px',
							}}
							title={
								mo.completedPairs !== undefined
									? `Completed: ${mo.completedPairs} / Total: ${mo.quantity}`
									: `Total: ${mo.quantity}`
							}
						>
							{mo.completedPairs !== undefined
								? `${mo.completedPairs}/${mo.quantity}`
								: `—/${mo.quantity}`}
						</div>
						{/* SKU + program — start of the "identifier" subgroup */}
						<div
							className='truncate'
							style={{
								width: '100%',
								maxWidth: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								fontSize: '0.78rem',
								fontWeight: 600,
								color: '#1E293B',
								marginTop: '8px',
							}}
							title={mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
						>
							{mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
						</div>
						{/* Legacy ID — paired tightly with the SKU above (small gap) */}
						<div
							className='truncate'
							style={{
								width: '100%',
								maxWidth: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								fontSize: '0.7rem',
								fontWeight: 500,
								color: '#64748B',
								minHeight: '1em',
								marginTop: '2px',
							}}
							title={legacyId || ''}
						>
							{legacyId || ''}
						</div>
						{/* Month name — separated from the subgroup with a big gap */}
						<div
							className='truncate'
							style={{
								width: '100%',
								maxWidth: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								fontSize: '0.7rem',
								fontWeight: 400,
								color: '#94A3B8',
								marginTop: '8px',
							}}
							title={moMonthName}
						>
							{moMonthName}
						</div>
					</div>
				)}
				{mo.locked && shuffleMode && (
					<Lock
						size={12}
						color='rgba(15, 23, 42, 0.55)'
						style={{
							position: 'absolute',
							bottom: 4,
							left: 12,
							display: clampedWidth > 40 ? 'block' : 'none',
							zIndex: 1,
						}}
					/>
				)}
				{isPrinted && <PrintedIndicator width={clampedWidth} />}
			</Box>
		);

		if (shuffleMode) return newPill;
		return (
			<MOTooltip
			key={`${mo.id}-${mo.machineId}-${mo.startTime.getTime()}`}
			mo={mo}
			isCurrentlyDragging={isCurrentlyDragging}
			isPast={isPast}
			formatDate={formatDate}
		>
				{newPill}
			</MOTooltip>
		);
	}

	const component = (
		<Box
			ref={provided.innerRef}
			{...(disabled || selectedMOs.size > 0 ? {} : provided.draggableProps)}
			{...(disabled || selectedMOs.size > 0 ? {} : provided.dragHandleProps)}
			onClick={handleClick}
			// Stable hooks for automated (E2E) tests — see the matching block in the new design.
			data-testid='mo-block'
			data-mo={mo.originalMo ?? ''}
			data-mo-id={mo.id}
			data-printed={String(Boolean(mo.printed))}
			data-mo-month={moMonthName}
			data-machine={mo.machineId}
			data-event={mo.event_type ?? ''}
			data-past={String(isPast)}
			data-locked={String(Boolean(mo.locked))}
			data-start={mo.startTime instanceof Date ? mo.startTime.toISOString() : String(mo.startTime)}
			sx={{
				position: 'absolute',
				top: 6,
				left: `${clampedLeft}px`,
				width: `${Math.max(clampedWidth, 4)}px`,
				height: isDowntimeOrChangeover ? 26 : 94,
				display: filterHidden ? 'none' : 'flex',
				backgroundColor: safeBlockColor,
				borderLeft: `${borderWidth} solid ${getBorderColor(mo.event_type, mo.priority)}`,
				borderRadius: 1,
				cursor: disabled ? 'not-allowed' : snapshot.isDragging ? 'grabbing' : 'grab',
				transition: 'all 0.3s ease',
				opacity: snapshot.isDragging
					? 0.8
					: shuffleMode && isDowntimeOrChangeover && !isQueueDragging
						? 0
						: isPast
								? 0.5
								: 1,
				visibility: shuffleMode && isDowntimeOrChangeover && !isQueueDragging ? 'hidden' : 'visible',
				pointerEvents: shuffleMode && isDowntimeOrChangeover ? 'none' : 'auto',
				filter: isPast
					? 'blur(2px)'
					: isQueueDragging && shuffleMode && isDowntimeOrChangeover
						? 'blur(8px)' // Extreme blur for downtime/changeover during queue dragging
						: 'none',
				transform: snapshot.isDragging ? 'rotate(2deg)' : 'none',
				animation: isDragging && pulseAnimation ? `${pulseAnimation} 1.5s infinite` : 'none',
				boxShadow: snapshot.isDragging
					? '0 4px 8px rgba(0,0,0,0.3)'
					: isSelected
						? '0 0 0 3px rgba(59, 130, 246, 1)'
						: selectedMO?.id === mo.id
							? '0 0 0 2px rgba(59, 130, 246, 1)'
							: '0 2px 4px rgba(0,0,0,0.2)',
				border: isSelected ? '2px solid rgba(59, 130, 246, 1)' : 'none',
				'&:hover': {
					transform: mo.locked ? 'none' : 'translateY(-2px)',
					boxShadow: mo.locked ? '0 2px 4px rgba(0,0,0,0.2)' : '0 4px 8px rgba(0,0,0,0.3)',
					brightness: mo.locked ? 1 : 1.1,
				},
				maxWidth: `${(numDays - clampedLeft / effectiveColumnWidth) * effectiveColumnWidth}px`,
				zIndex: snapshot.isDragging ? 20 : 10, // Ensure scheduled MOs render above the preview (z-index 1)
				overflow: 'hidden', // Prevent text overflow
				flexDirection: 'column',
				justifyContent: 'flex-start',
			}}
		>
			{shuffleMode && clampedWidth > 40 && (
				<Checkbox
					checked={isSelected}
					onClick={handleCheckboxClick}
					size='small'
					sx={{
						position: 'absolute',
						top: 2,
						left: 2,
						padding: 0.5,
						color: 'white',
						zIndex: 1,
						'&.Mui-checked': {
							color: 'white',
						},
						'& .MuiSvgIcon-root': {
							fontSize: 16,
							filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))',
						},
					}}
				/>
			)}
			{isDowntimeOrChangeover
				? // For downtime/changeover, show only event type
					clampedWidth > 30 && (
						<div
							className='px-4 py-0.5 text-white text-xs font-medium truncate'
							style={{
								width: '100%',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
								paddingLeft: shuffleMode && clampedWidth > 40 ? '24px' : '12px',
							}}
						>
							{formattedEventType || mo.id}
						</div>
					)
				: // For regular MOs, show all 5 required fields
					clampedWidth > 30 && (
						<div
							className=' py-1 text-white text-xs'
							style={{
								width: '100%',
								display: 'flex',
								flexDirection: 'column',
								gap: '2px',
								paddingLeft: shuffleMode && clampedWidth > 40 ? '24px' : '12px',
								paddingTop: '4px',
							}}
						>
							{/* Mo Number */}
							<div
								className='font-medium truncate'
								style={{
									width: '100%',
									maxWidth: '100%',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
									whiteSpace: 'nowrap',
								}}
								title={moNumber}
							>
								{moNumber}
							</div>
							{/* Pairs progress: completed/total */}
							<div
								className='opacity-95 truncate'
								style={{
									width: '100%',
									maxWidth: '100%',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
									whiteSpace: 'nowrap',
								}}
								title={
									mo.completedPairs !== undefined
										? `Completed: ${mo.completedPairs} / Total: ${mo.quantity}`
										: `Total: ${mo.quantity}`
								}
							>
								{mo.completedPairs !== undefined
									? `${mo.completedPairs}/${mo.quantity}`
									: `—/${mo.quantity}`}
							</div>
							{/* Legacy ID - Always render to maintain spacing */}
							<div
								className='opacity-90 truncate'
								style={{
									width: '100%',
									maxWidth: '100%',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
									whiteSpace: 'nowrap',
									minHeight: '1em', // Maintain height even when empty
								}}
								title={legacyId || ''}
							>
								{legacyId || ''}
							</div>
							{/* Item Number (SKU) — appends program number when present */}
							<div
								className='opacity-90 truncate'
								style={{
									width: '100%',
									maxWidth: '100%',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
									whiteSpace: 'nowrap',
								}}
								title={mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
							>
								{mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
							</div>
							{/* MO Month */}
							<div
								className='opacity-90 truncate'
								style={{
									width: '100%',
									maxWidth: '100%',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
									whiteSpace: 'nowrap',
								}}
								title={moMonth}
							>
								{moMonth}
							</div>
						</div>
					)}
			{/* Show lock icon only when not in view-only mode and not downtime/changeover */}
			{mo.locked && shuffleMode && !isDowntimeOrChangeover && (
				<Lock
					size={12}
					className='absolute bottom-1 left-1 text-white'
					style={{ display: clampedWidth > 40 ? 'block' : 'none', zIndex: 1 }}
				/>
			)}
			{/* Printed indicator for MOs already physically printed */}
			{isPrinted && !isDowntimeOrChangeover && (
				<PrintedIndicator width={clampedWidth} />
			)}
		</Box>
	);

	if (shuffleMode) {
		return component;
	}

	return (
		<MOTooltip
			key={`${mo.id}-${mo.machineId}-${mo.startTime.getTime()}`}
			mo={mo}
			isCurrentlyDragging={isCurrentlyDragging}
			isPast={isPast}
			formatDate={formatDate}
		>
			{component}
		</MOTooltip>
	);
};

export default React.memo(MOBlock);
