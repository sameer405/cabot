import React, { useMemo } from 'react';
import { Tooltip, TooltipProps } from '@mui/material';
import { ScheduledMO, QueueMO } from '../types';
import { getSKUColor, getPriorityColor, getPriorityLabel } from '../utils';

interface MOTooltipContentProps {
	mo: ScheduledMO | QueueMO;
	formatDate: (date: Date) => string;
}

const FieldRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
	<div style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: '0.73rem', lineHeight: 1.55 }}>
		<span style={{ color: '#4b5563', flexShrink: 0, minWidth: 62, fontWeight: 600, textTransform: 'uppercase', fontSize: '0.62rem', letterSpacing: '0.04em' }}>
			{label}
		</span>
		<span style={{ color: '#111827', fontWeight: 500, wordBreak: 'break-word' }}>
			{value}
		</span>
	</div>
);

const Divider = () => (
	<div style={{ height: 1, backgroundColor: '#f3f4f6', margin: '6px 0' }} />
);

const MOTooltipContent: React.FC<MOTooltipContentProps> = ({ mo, formatDate }) => {
	const content = useMemo(() => {
		const isScheduledMO = 'startTime' in mo && 'endTime' in mo;
		const scheduledMO = isScheduledMO ? (mo as ScheduledMO) : null;
		const queueMO = !isScheduledMO ? (mo as QueueMO) : null;

		const legacyId = mo.originalCsvRow?.legacy_id || queueMO?.legacyId || '';
		const orderedQty = mo.originalCsvRow?.ordered_qty ?? mo.quantity;
		const batch = mo.originalCsvRow?.batch;
		const program = (mo as ScheduledMO).originalProgram || (mo as QueueMO).originalProgram;
		const displaySku = program ? `${mo.sku}-${program}` : mo.sku;
		const blockColor = getSKUColor(mo.sku);
		const priorityColor = getPriorityColor(mo.priority);
		const priorityLabel = getPriorityLabel(mo.priority);

		return (
			<div style={{ minWidth: 240, maxWidth: 284 }}>
				{/* Colored header */}
				<div
					style={{
						backgroundColor: blockColor,
						padding: '10px 14px',
						borderRadius: '8px 8px 0 0',
					}}
				>
					<div
						style={{
							color: 'white',
							fontWeight: 700,
							fontSize: '0.8rem',
							fontFamily: 'ui-monospace, monospace',
							letterSpacing: '0.01em',
						}}
					>
						{mo.id}
					</div>
					{legacyId && (
						<div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.68rem', marginTop: 3 }}>
							{legacyId}
						</div>
					)}
				</div>

				{/* Body */}
				<div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 1 }}>
					{/* Identifiers */}
					<FieldRow label='SKU' value={displaySku} />

					{/* Product details */}
					{(mo.style || mo.color || mo.size || scheduledMO?.event_type) && <Divider />}
					{mo.style && <FieldRow label='Style' value={mo.style} />}
					{mo.color && <FieldRow label='Color' value={mo.color} />}
					{mo.size && <FieldRow label='Size' value={mo.size} />}
					{scheduledMO?.event_type && <FieldRow label='Event' value={scheduledMO.event_type} />}

					{/* Machine */}
					{scheduledMO?.machineId && <FieldRow label='Machine' value={scheduledMO.machineId} />}
					{queueMO?.machineConfig && <FieldRow label='Config' value={queueMO.machineConfig} />}
					{queueMO?.location && <FieldRow label='Location' value={queueMO.location} />}

					{/* Schedule */}
					<Divider />
					<FieldRow
						label='Pairs'
						value={
							scheduledMO?.completedPairs !== undefined
								? `${scheduledMO.completedPairs} / ${orderedQty}`
								: `— / ${orderedQty}`
						}
					/>
					{batch && <FieldRow label='Batch' value={String(batch)} />}
					{scheduledMO && (
						<FieldRow label='Duration' value={`${Math.round(scheduledMO.duration * 60)} min`} />
					)}
					{queueMO && (
						<FieldRow label='Duration' value={`${Math.round(queueMO.estimatedDuration * 60)} min`} />
					)}
					{scheduledMO?.startTime && <FieldRow label='Start' value={formatDate(scheduledMO.startTime)} />}
					{scheduledMO?.endTime && <FieldRow label='End' value={formatDate(scheduledMO.endTime)} />}
					{queueMO?.dueDate && <FieldRow label='Due' value={formatDate(queueMO.dueDate)} />}

					{/* Priority badge */}
					<Divider />
					<div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
						<span
							style={{
								color: '#4b5563',
								fontWeight: 600,
								textTransform: 'uppercase',
								fontSize: '0.62rem',
								letterSpacing: '0.04em',
								minWidth: 62,
								flexShrink: 0,
							}}
						>
							Priority
						</span>
						<span
							style={{
								backgroundColor: priorityColor + '20',
								color: priorityColor,
								padding: '2px 8px',
								borderRadius: 9999,
								fontSize: '0.68rem',
								fontWeight: 700,
							}}
						>
							{priorityLabel}
						</span>
					</div>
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
			enterDelay={500}
			enterNextDelay={500}
			leaveDelay={0}
			disableFocusListener
			disableTouchListener
			disableInteractive
			slotProps={{
				tooltip: {
					sx: {
						bgcolor: 'background.paper',
						color: 'text.primary',
						boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
						border: '1px solid',
						borderColor: 'divider',
						borderRadius: 2,
						p: 0,
						maxWidth: 300,
						overflow: 'hidden',
					},
				},
				arrow: {
					sx: {
						color: 'background.paper',
						'&::before': {
							border: '1px solid',
							borderColor: 'divider',
						},
					},
				},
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
