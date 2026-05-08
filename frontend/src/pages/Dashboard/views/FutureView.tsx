import React, { useMemo, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { CalendarClock, RefreshCcw, Hourglass, AlertTriangle, ListChecks } from 'lucide-react';
import PageHeader from '../layout/PageHeader';
import Stat from '../components/Stat';
import Segmented from '../components/Segmented';
import Pill from '../components/Pill';
import SortableTable, { SortableColumn } from '../components/SortableTable';
import ChangeoverDetail from '../components/ChangeoverDetail';
import { DashboardData, FutureWindow } from '../types';
import { UpcomingChangeover, buildFuture, formatDateTime, formatHours, formatNumber } from '../dashboardUtils';
import { changeoverKindColors, colors, radii } from '../styles';
import { useTechAssignments } from '../hooks/useTechAssignments';

interface Props {
	data: DashboardData;
	now: Date;
}

const WINDOW_OPTIONS: { value: FutureWindow; label: string }[] = [
	{ value: '24h', label: 'Next 24h' },
	{ value: '3d', label: 'Next 3 days' },
	{ value: '7d', label: 'Next 7 days' },
];

const FutureView: React.FC<Props> = ({ data, now }) => {
	const [window, setWindow] = useState<FutureWindow>('24h');
	const view = useMemo(() => buildFuture(data, now, window), [data, now, window]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const { get } = useTechAssignments();

	const selected = useMemo(
		() => view.upcoming.find((c) => c.id === selectedId) ?? view.upcoming[0] ?? null,
		[view.upcoming, selectedId],
	);

	const cols: SortableColumn<UpcomingChangeover>[] = [
		{
			key: 'startDate',
			header: 'Starts',
			width: 160,
			sortValue: (r) => r.startDate.getTime(),
			render: (r) => (
				<Stack>
					<Typography sx={{ fontSize: '0.83rem', fontWeight: 600, color: colors.text, lineHeight: 1.2 }}>
						{formatDateTime(r.startDate)}
					</Typography>
					<Typography sx={{ fontSize: '0.7rem', color: colors.textFaint, lineHeight: 1.2 }}>
						{formatNumber(r.durationMinutes)} min
					</Typography>
				</Stack>
			),
		},
		{
			key: 'machine_id',
			header: 'Machine',
			width: 120,
			sortValue: (r) => r.machine_id,
			render: (r) => (
				<Stack>
					<Typography
						sx={{
							fontFamily: 'JetBrains Mono, monospace',
							fontWeight: 700,
							fontSize: '0.83rem',
							color: colors.text,
							lineHeight: 1.2,
						}}
					>
						{r.machine_id}
					</Typography>
					{r.machineConfig ? (
						<Typography sx={{ fontSize: '0.68rem', color: colors.textFaint, lineHeight: 1.2 }}>
							{r.machineConfig}
						</Typography>
					) : null}
				</Stack>
			),
		},
		{
			key: 'kind',
			header: 'Type',
			width: 130,
			sortValue: (r) => r.kind,
			render: (r) => <Pill color={changeoverKindColors[r.kind]}>{r.kind.toUpperCase()}</Pill>,
		},
		{
			key: 'transition',
			header: 'Transition',
			sortValue: (r) => `${r.fromSku ?? ''}→${r.toSku}`,
			render: (r) => (
				<Stack direction='row' alignItems='center' gap={0.75} sx={{ minWidth: 0 }}>
					<Typography
						sx={{
							fontFamily: 'JetBrains Mono, monospace',
							fontSize: '0.78rem',
							color: colors.textMuted,
							whiteSpace: 'nowrap',
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							maxWidth: 160,
						}}
						title={r.fromSku ?? ''}
					>
						{r.fromSku ?? '—'}
					</Typography>
					<Box sx={{ color: colors.textFaint, fontSize: '0.85rem' }}>→</Box>
					<Typography
						sx={{
							fontFamily: 'JetBrains Mono, monospace',
							fontSize: '0.78rem',
							fontWeight: 700,
							color: colors.text,
							whiteSpace: 'nowrap',
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							maxWidth: 160,
						}}
						title={r.toSku}
					>
						{r.toSku}
					</Typography>
				</Stack>
			),
		},
		{
			key: 'tech',
			header: 'Technician',
			width: 160,
			sortValue: (r) => get(r.id)?.technician ?? '',
			render: (r) => {
				const a = get(r.id);
				return a?.technician ? (
					<Pill
						color={{
							fg: colors.success,
							bg: colors.successBg,
							border: colors.successBorder,
						}}
					>
						{a.technician}
					</Pill>
				) : (
					<Typography sx={{ fontSize: '0.75rem', color: colors.textFaint, fontStyle: 'italic' }}>
						unassigned
					</Typography>
				);
			},
		},
	];

	const idleCols: SortableColumn<(typeof view.idleMachines)[number]>[] = [
		{
			key: 'machine_id',
			header: 'Machine',
			width: 120,
			sortValue: (r) => r.machine_id,
			render: (r) => (
				<Typography
					sx={{
						fontFamily: 'JetBrains Mono, monospace',
						fontWeight: 700,
						fontSize: '0.85rem',
						color: colors.text,
					}}
				>
					{r.machine_id}
				</Typography>
			),
		},
		{
			key: 'remaining_days',
			header: 'Idle days',
			width: 220,
			sortValue: (r) => r.remaining_days,
			render: (r) => {
				const max = 28; // approx month length
				const pct = Math.max(2, Math.min(100, (r.remaining_days / max) * 100));
				const tone =
					r.remaining_days >= 10 ? colors.error : r.remaining_days >= 5 ? colors.warning : colors.info;
				return (
					<Stack direction='row' alignItems='center' gap={1} sx={{ width: '100%' }}>
						<Box
							sx={{
								flex: 1,
								height: 6,
								borderRadius: 999,
								bgcolor: colors.bgDeep,
								position: 'relative',
								overflow: 'hidden',
							}}
						>
							<Box
								sx={{
									position: 'absolute',
									inset: 0,
									width: `${pct}%`,
									bgcolor: tone,
								}}
							/>
						</Box>
						<Typography
							sx={{
								fontVariantNumeric: 'tabular-nums',
								fontWeight: 700,
								fontSize: '0.85rem',
								color: tone,
								minWidth: 56,
								textAlign: 'right',
							}}
						>
							{r.remaining_days.toFixed(1)} d
						</Typography>
					</Stack>
				);
			},
		},
		{
			key: 'severity',
			header: 'Severity',
			width: 130,
			sortValue: (r) => r.remaining_days,
			render: (r) =>
				r.remaining_days >= 10 ? (
					<Pill color={{ fg: colors.error, bg: colors.errorBg, border: colors.errorBorder }}>Critical</Pill>
				) : r.remaining_days >= 5 ? (
					<Pill color={{ fg: colors.warning, bg: colors.warningBg, border: colors.warningBorder }}>
						Watch
					</Pill>
				) : (
					<Pill color={{ fg: colors.info, bg: colors.infoBg, border: colors.infoBorder }}>Low</Pill>
				),
		},
		{
			key: 'nextEventAt',
			header: 'Next scheduled event',
			sortValue: (r) => r.nextEventAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
			render: (r) =>
				r.nextEventAt ? (
					<Typography sx={{ fontSize: '0.83rem', color: colors.text }}>
						{formatDateTime(r.nextEventAt)}
					</Typography>
				) : (
					<Typography sx={{ fontSize: '0.78rem', color: colors.error, fontStyle: 'italic' }}>
						no upcoming events
					</Typography>
				),
		},
	];

	return (
		<>
			<PageHeader
				eyebrow='Future'
				title='What planning needs to act on'
				subtitle='Upcoming changeovers (each needs a technician) and machines with idle capacity to fill.'
				right={<Segmented value={window} onChange={setWindow} options={WINDOW_OPTIONS} />}
			/>

			<Stack direction='row' gap={2} flexWrap='wrap' mb={3}>
				<Stat
					label='Scheduled MOs'
					value={formatNumber(view.scheduledMos)}
					accent='default'
					icon={<ListChecks size={15} />}
					hint='Distinct MOs with run rows in window'
				/>
				<Stat
					label='Run hours'
					value={formatHours(view.scheduledRunHours * 60)}
					accent='info'
					icon={<Hourglass size={15} />}
				/>
				<Stat
					label='Upcoming changeovers'
					value={formatNumber(view.upcoming.length)}
					accent='warning'
					icon={<RefreshCcw size={15} />}
					hint={
						<Stack direction='row' gap={0.75} flexWrap='wrap'>
							<Pill color={changeoverKindColors.size}>{view.changeoverByKind.size} size</Pill>
							<Pill color={changeoverKindColors.color}>{view.changeoverByKind.color} color</Pill>
							<Pill color={changeoverKindColors.style}>{view.changeoverByKind.style} style</Pill>
						</Stack>
					}
				/>
				<Stat
					label='Idle machines this month'
					value={formatNumber(view.idleMachines.length)}
					accent='error'
					icon={<AlertTriangle size={15} />}
					hint='Have remaining_days > 0'
				/>
			</Stack>

			{/* CHANGEOVERS */}
			<Stack
				direction='row'
				alignItems='flex-start'
				justifyContent='space-between'
				sx={{ mt: 2, mb: 2.5 }}
				flexWrap='wrap'
				gap={2}
			>
				<Stack direction='row' alignItems='flex-start' gap={1.75} sx={{ minWidth: 0 }}>
					<Box
						sx={{
							width: 36,
							height: 36,
							borderRadius: `${radii.md}px`,
							bgcolor: colors.warningBg,
							color: colors.warning,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							flexShrink: 0,
							border: `1px solid ${colors.warningBorder}`,
						}}
					>
						<RefreshCcw size={17} strokeWidth={2.2} />
					</Box>
					<Stack gap={0.5} sx={{ minWidth: 0, mt: 0.25 }}>
						<Typography
							sx={{
								fontSize: '1.1rem',
								fontWeight: 700,
								color: colors.text,
								lineHeight: 1.2,
								letterSpacing: '-0.015em',
							}}
						>
							Upcoming changeovers
						</Typography>
						<Typography sx={{ fontSize: '0.82rem', color: colors.textSubtle, lineHeight: 1.5 }}>
							Click any row to see the full FROM → TO transition and assign a technician.
						</Typography>
					</Stack>
				</Stack>
				{view.upcoming.length > 0 ? (
					<Pill>
						<CalendarClock size={11} strokeWidth={2.4} />
						{view.upcoming.length} upcoming
					</Pill>
				) : null}
			</Stack>

			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: { xs: '1fr', xl: 'minmax(0, 1.4fr) minmax(0, 1fr)' },
					gap: 2,
					mb: 5,
				}}
			>
				<Box sx={{ minWidth: 0 }}>
					<SortableTable
						rows={view.upcoming}
						columns={cols}
						getRowId={(r) => r.id}
						defaultSort={{ key: 'startDate', direction: 'asc' }}
						onSelect={(r) => setSelectedId(r.id)}
						selectedId={selected?.id ?? null}
						emptyMessage={`No changeovers in the next ${window === '24h' ? '24 hours' : window === '3d' ? '3 days' : '7 days'}.`}
						maxHeight={520}
					/>
				</Box>

				<Box sx={{ minWidth: 0 }}>
					{selected ? (
						<ChangeoverDetail changeover={selected} onClose={() => setSelectedId(null)} />
					) : (
						<Box
							sx={{
								border: `1px dashed ${colors.borderStrong}`,
								borderRadius: `${radii.lg}px`,
								p: 4,
								textAlign: 'center',
								color: colors.textSubtle,
								bgcolor: colors.surface,
							}}
						>
							<Typography sx={{ fontSize: '0.85rem' }}>
								Select a changeover to inspect FROM → TO and assign a technician.
							</Typography>
						</Box>
					)}
				</Box>
			</Box>

			{/* IDLE CAPACITY (separate concern, separated visually) */}
			<Box
				sx={{
					mt: 4,
					pt: 4,
					borderTop: `1px dashed ${colors.border}`,
				}}
			>
				<Stack
					direction='row'
					alignItems='flex-start'
					justifyContent='space-between'
					sx={{ mb: 2.5 }}
					flexWrap='wrap'
					gap={2}
				>
					<Stack direction='row' alignItems='flex-start' gap={1.75} sx={{ minWidth: 0 }}>
						<Box
							sx={{
								width: 36,
								height: 36,
								borderRadius: `${radii.md}px`,
								bgcolor: colors.errorBg,
								color: colors.error,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								flexShrink: 0,
								border: `1px solid ${colors.errorBorder}`,
							}}
						>
							<AlertTriangle size={17} strokeWidth={2.2} />
						</Box>
						<Stack gap={0.5} sx={{ minWidth: 0, mt: 0.25 }}>
							<Typography
								sx={{
									fontSize: '1.1rem',
									fontWeight: 700,
									color: colors.text,
									lineHeight: 1.2,
									letterSpacing: '-0.015em',
								}}
							>
								Idle capacity to fill
							</Typography>
							<Typography sx={{ fontSize: '0.82rem', color: colors.textSubtle, lineHeight: 1.5 }}>
								These machines have spare days this month. Top of the list = most pressing to schedule.
							</Typography>
						</Stack>
					</Stack>
					{view.idleMachines.length > 0 ? (
						<Pill color={{ fg: colors.error, bg: colors.errorBg, border: colors.errorBorder }}>
							{view.idleMachines.filter((m) => m.remaining_days >= 10).length} critical
						</Pill>
					) : null}
				</Stack>

				<SortableTable
					rows={view.idleMachines}
					columns={idleCols}
					getRowId={(r) => r.machine_id}
					defaultSort={{ key: 'remaining_days', direction: 'desc' }}
					highlightRow={(r) => r.remaining_days >= 10}
					emptyMessage='No machines with idle capacity. Floor is fully scheduled.'
					maxHeight={480}
				/>
				<Typography sx={{ fontSize: '0.72rem', color: colors.textFaint, mt: 1.5 }}>
					Source: <code>df_remaining_capacity</code> joined with <code>df_schedule_final</code> for the next event time.
				</Typography>
			</Box>
		</>
	);
};

export default FutureView;
