import React, { useMemo, useCallback } from 'react';
import { Box, Checkbox } from '@mui/material';
import { DraggableProvided, DraggableStateSnapshot } from '@hello-pangea/dnd';
import { Lock } from 'lucide-react';
import { ScheduledMO } from '../types';
import { getBorderColor, isDowntimeOrChangeover as checkIsDowntimeOrChangeover } from '../utils';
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
	onMOClick,
	onMOCheckboxToggle,
	formatDate,
}) => {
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

	// Helper function to format date as month-only
	const formatMoMonth = useCallback((date: Date): string => {
		return `Month: ${date.toLocaleDateString('en-US', { month: 'long' })}`;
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

	// Memoize formatted MO month
	const moMonth = useMemo(() => {
		return formatMoMonth(mo.startTime);
	}, [mo.startTime, formatMoMonth]);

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

	const component = (
		<Box
			ref={provided.innerRef}
			{...(disabled || selectedMOs.size > 0 ? {} : provided.draggableProps)}
			{...(disabled || selectedMOs.size > 0 ? {} : provided.dragHandleProps)}
			onClick={handleClick}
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
			{isPrinted && !isDowntimeOrChangeover && clampedWidth > 40 && (
				<Box
					sx={{
						position: 'absolute',
						top: 4,
						right: 4,
						width: 16,
						height: 16,
						borderRadius: '50%',
						backgroundColor: 'rgba(255, 255, 255, 0.9)',
						border: '1px solid rgba(0, 0, 0, 0.55)',
						color: 'rgba(0, 0, 0, 0.8)',
						fontSize: '0.65rem',
						fontWeight: 800,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						lineHeight: 1,
						zIndex: 2,
					}}
					title='Printed'
				>
					P
				</Box>
			)}
		</Box>
	);

	if (shuffleMode) {
		return component;
	}

	return (
		<MOTooltip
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
