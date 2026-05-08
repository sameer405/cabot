import React, { useMemo } from 'react';
import { Tooltip, TooltipProps } from '@mui/material';
import { ScheduledMO, QueueMO } from '../types';

interface MOTooltipContentProps {
	mo: ScheduledMO | QueueMO;
	formatDate: (date: Date) => string;
}

const MOTooltipContent: React.FC<MOTooltipContentProps> = ({ mo, formatDate }) => {
	const content = useMemo(() => {
		// Get batch and ordered_qty from originalCsvRow if available
		const batch = mo.originalCsvRow?.batch;
		const orderedQty = mo.originalCsvRow?.ordered_qty;

		// Check if it's a ScheduledMO or QueueMO
		const isScheduledMO = 'startTime' in mo && 'endTime' in mo;
		const scheduledMO = isScheduledMO ? (mo as ScheduledMO) : null;
		const queueMO = !isScheduledMO ? (mo as QueueMO) : null;

		return (
			<div style={{ textAlign: 'left', lineHeight: 1.6 }}>
				<div>
					<strong>ID:</strong> {mo.id}
				</div>
				{(mo.originalCsvRow?.legacy_id || queueMO?.legacyId) && (
					<div>
						<strong>Legacy ID:</strong> {mo.originalCsvRow?.legacy_id || queueMO?.legacyId}
					</div>
				)}
				<div>
					<strong>SKU:</strong> {mo.sku}
				</div>
				{scheduledMO?.event_type && (
					<div>
						<strong>Event Type:</strong> {scheduledMO.event_type}
					</div>
				)}
				{mo.style && (
					<div>
						<strong>Style:</strong> {mo.style}
					</div>
				)}
				{mo.color && (
					<div>
						<strong>Color:</strong> {mo.color}
					</div>
				)}
				{mo.size && (
					<div>
						<strong>Size:</strong> {mo.size}
					</div>
				)}
				{scheduledMO?.machineId && (
					<div>
						<strong>Machine:</strong> {scheduledMO.machineId}
					</div>
				)}
				{queueMO?.machineConfig && (
					<div>
						<strong>Machine Config:</strong> {queueMO.machineConfig}
					</div>
				)}
				{queueMO?.location && (
					<div>
						<strong>Location:</strong> {queueMO.location}
					</div>
				)}
				<div>
					<strong>Quantity:</strong> {orderedQty !== undefined ? orderedQty : mo.quantity}
				</div>
				{batch && (
					<div>
						<strong>Batch:</strong> {batch}
					</div>
				)}
				{scheduledMO && (
					<div>
						<strong>Duration:</strong> {Math.round(scheduledMO.duration * 60)} min
					</div>
				)}
				{queueMO && (
					<div>
						<strong>Duration:</strong> {Math.round(queueMO.estimatedDuration * 60)} min (
						{queueMO.estimatedDuration.toFixed(1)}h)
					</div>
				)}
				{scheduledMO?.startTime && (
					<div>
						<strong>Start:</strong> {formatDate(scheduledMO.startTime)}
					</div>
				)}
				{scheduledMO?.endTime && (
					<div>
						<strong>End:</strong> {formatDate(scheduledMO.endTime)}
					</div>
				)}
				{queueMO?.dueDate && (
					<div>
						<strong>Due Date:</strong> {formatDate(queueMO.dueDate)}
					</div>
				)}
				<div>
					<strong>Priority:</strong> {mo.priority}
				</div>
			</div>
		);
	}, [mo, formatDate]);

	return content;
};

interface MOTooltipProps extends Omit<TooltipProps, 'title' | 'children'> {
	mo: ScheduledMO | QueueMO;
	isCurrentlyDragging?: boolean;
	isPast?: boolean;
	formatDate: (date: Date) => string;
	children: React.ReactElement;
}

const MOTooltip: React.FC<MOTooltipProps> = ({
	mo,
	isCurrentlyDragging = false,
	isPast = false,
	formatDate,
	children,
	...tooltipProps
}) => {
	const tooltipContent = useMemo(() => {
		if (isCurrentlyDragging || isPast) return null;
		return <MOTooltipContent mo={mo} formatDate={formatDate} />;
	}, [mo, isCurrentlyDragging, isPast, formatDate]);

	return (
		<Tooltip
			title={tooltipContent}
			placement='top'
			arrow
			enterDelay={0}
			leaveDelay={0}
			disableFocusListener
			disableTouchListener
			disableInteractive
			slotProps={{
				popper: {
					style: { pointerEvents: 'none' },
					modifiers: [
						{
							name: 'preventOverflow',
							enabled: true,
						},
					],
				},
			}}
			{...tooltipProps}
		>
			{children}
		</Tooltip>
	);
};

export default React.memo(MOTooltip);
