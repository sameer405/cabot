import React, { useMemo, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { Clock, ListChecks, Package, RefreshCcw, Hourglass, ScanLine, AlertTriangle, CheckCircle2 } from 'lucide-react';
import PageHeader from '../layout/PageHeader';
import Stat from '../components/Stat';
import Segmented from '../components/Segmented';
import SortableTable, { SortableColumn } from '../components/SortableTable';
import Pill from '../components/Pill';
import Card from '../components/Card';
import { DashboardData, FinishedMoRow, LookbackWindow } from '../types';
import {
	LookbackBucket,
	UnscannedMo,
	UNSCANNED_HEALTHY_HOURS,
	buildLookback,
	buildUnscanned,
	formatDateTime,
	formatHours,
	formatNumber,
} from '../dashboardUtils';
import { changeoverKindColors, colors } from '../styles';

interface Props {
	data: DashboardData;
	now: Date;
}

const WINDOW_OPTIONS: { value: LookbackWindow; label: string }[] = [
	{ value: '24h', label: 'Past 24h' },
	{ value: '3d', label: 'Past 3 days' },
	{ value: '7d', label: 'Past 7 days' },
];

const SCANNED_PILL = { fg: '#047857', bg: colors.successBg, border: colors.successBorder };
const UNSCANNED_PILL = { fg: '#b91c1c', bg: colors.errorBg, border: colors.errorBorder };
const OVERDUE_PILL = { fg: '#b91c1c', bg: colors.errorBg, border: colors.errorBorder };
const HEALTHY_PILL = { fg: '#b45309', bg: colors.warningBg, border: colors.warningBorder };

function formatHoursSince(h: number): string {
	if (!Number.isFinite(h) || h < 0) return '–';
	if (h < 1) return `${Math.round(h * 60)} m`;
	if (h < 24) return `${h.toFixed(1)} h`;
	const d = h / 24;
	return `${d.toFixed(d >= 10 ? 0 : 1)} d`;
}

const ExpandedMoList: React.FC<{ mos: FinishedMoRow[] }> = ({ mos }) => {
	if (mos.length === 0) {
		return (
			<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle, py: 0.5 }}>
				No finished MOs in this window.
			</Typography>
		);
	}
	return (
		<Box>
			<Typography
				sx={{
					fontSize: '0.7rem',
					fontWeight: 600,
					textTransform: 'uppercase',
					letterSpacing: '0.06em',
					color: colors.textMuted,
					mb: 0.75,
				}}
			>
				Finished MOs · newest first ({mos.length})
			</Typography>
			<Box
				component='table'
				sx={{
					width: '100%',
					borderCollapse: 'separate',
					borderSpacing: 0,
					fontSize: '0.78rem',
					bgcolor: colors.surface,
					border: `1px solid ${colors.border}`,
					borderRadius: 1,
					overflow: 'hidden',
				}}
			>
				<Box component='thead'>
					<Box component='tr'>
						{['MO', 'SKU', 'Qty', 'Finished', 'Scanned'].map((h, i) => (
							<Box
								key={h}
								component='th'
								sx={{
									textAlign: i === 2 ? 'right' : 'left',
									px: 1.25,
									py: 0.75,
									fontSize: '0.65rem',
									fontWeight: 600,
									textTransform: 'uppercase',
									letterSpacing: '0.06em',
									color: colors.textMuted,
									bgcolor: colors.bgDeep,
									borderBottom: `1px solid ${colors.border}`,
									whiteSpace: 'nowrap',
								}}
							>
								{h}
							</Box>
						))}
					</Box>
				</Box>
				<Box component='tbody'>
					{mos.map((m, idx) => (
						<Box
							key={`${m.mo}-${idx}`}
							component='tr'
							sx={{
								bgcolor: m.isScanned ? colors.successBg : colors.errorBg,
							}}
						>
							<Box
								component='td'
								sx={{
									px: 1.25,
									py: 0.7,
									fontFamily: 'JetBrains Mono, monospace',
									fontWeight: 600,
									color: m.isScanned ? '#047857' : '#b91c1c',
									borderBottom: `1px solid ${colors.border}`,
								}}
							>
								{m.mo}
							</Box>
							<Box
								component='td'
								sx={{
									px: 1.25,
									py: 0.7,
									fontFamily: 'JetBrains Mono, monospace',
									color: colors.text,
									borderBottom: `1px solid ${colors.border}`,
								}}
							>
								{m.sku}
							</Box>
							<Box
								component='td'
								sx={{
									px: 1.25,
									py: 0.7,
									textAlign: 'right',
									fontVariantNumeric: 'tabular-nums',
									color: colors.text,
									borderBottom: `1px solid ${colors.border}`,
								}}
							>
								{formatNumber(Number(m.ordered_qty) || 0)}
							</Box>
							<Box
								component='td'
								sx={{
									px: 1.25,
									py: 0.7,
									color: colors.textMuted,
									borderBottom: `1px solid ${colors.border}`,
									whiteSpace: 'nowrap',
								}}
							>
								{formatDateTime(m.finishDate)}
							</Box>
							<Box
								component='td'
								sx={{
									px: 1.25,
									py: 0.7,
									borderBottom: `1px solid ${colors.border}`,
								}}
							>
								<Pill color={m.isScanned ? SCANNED_PILL : UNSCANNED_PILL} dense>
									{m.isScanned ? 'scanned' : 'not scanned'}
								</Pill>
							</Box>
						</Box>
					))}
				</Box>
			</Box>
		</Box>
	);
};

const UnscannedSummary: React.FC<{ rows: UnscannedMo[] }> = ({ rows }) => {
	const overdue = rows.filter((r) => r.severity === 'overdue').length;
	const healthy = rows.length - overdue;

	const columns: SortableColumn<UnscannedMo>[] = [
		{
			key: 'mo',
			header: 'MO',
			width: 110,
			sortValue: (r) => r.mo,
			render: (r) => (
				<Typography
					sx={{
						fontFamily: 'JetBrains Mono, monospace',
						fontSize: '0.82rem',
						fontWeight: 600,
						color: r.severity === 'overdue' ? '#b91c1c' : '#b45309',
					}}
				>
					{r.mo}
				</Typography>
			),
		},
		{
			key: 'machine_id',
			header: 'Machine',
			width: 100,
			sortValue: (r) => r.machine_id,
			render: (r) => (
				<Typography sx={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem' }}>
					{r.machine_id}
				</Typography>
			),
		},
		{
			key: 'sku',
			header: 'SKU',
			sortValue: (r) => r.sku,
			render: (r) => (
				<Typography sx={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem', color: colors.text }}>
					{r.sku}
				</Typography>
			),
		},
		{
			key: 'ordered_qty',
			header: 'Qty',
			align: 'right',
			width: 80,
			sortValue: (r) => r.ordered_qty,
			render: (r) => formatNumber(r.ordered_qty),
		},
		{
			key: 'finish',
			header: 'Finished',
			width: 140,
			sortValue: (r) => r.finishDate.getTime(),
			render: (r) => (
				<Typography sx={{ fontSize: '0.8rem', color: colors.textMuted, whiteSpace: 'nowrap' }}>
					{formatDateTime(r.finishDate)}
				</Typography>
			),
		},
		{
			key: 'hours',
			header: 'Since finish',
			align: 'right',
			width: 110,
			sortValue: (r) => r.hoursSinceFinish,
			render: (r) => (
				<Typography
					sx={{
						fontVariantNumeric: 'tabular-nums',
						fontSize: '0.82rem',
						fontWeight: 600,
						color: r.severity === 'overdue' ? '#b91c1c' : '#b45309',
					}}
				>
					{formatHoursSince(r.hoursSinceFinish)}
				</Typography>
			),
		},
		{
			key: 'severity',
			header: 'Status',
			width: 130,
			sortValue: (r) => (r.severity === 'overdue' ? 1 : 0),
			render: (r) => (
				<Pill color={r.severity === 'overdue' ? OVERDUE_PILL : HEALTHY_PILL} dense>
					{r.severity === 'overdue' ? `overdue ≥ ${UNSCANNED_HEALTHY_HOURS}h` : 'in transit'}
				</Pill>
			),
		},
	];

	return (
		<Card pad={2.5} sx={{ mb: 3, borderColor: rows.length > 0 ? colors.errorBorder : colors.border }}>
			<Stack direction='row' alignItems='flex-start' justifyContent='space-between' gap={2} mb={2}>
				<Stack direction='row' gap={1.5} alignItems='center'>
					<Box
						sx={{
							width: 36,
							height: 36,
							borderRadius: 1,
							bgcolor: rows.length > 0 ? colors.errorBg : colors.successBg,
							color: rows.length > 0 ? colors.error : colors.success,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
						}}
					>
						{rows.length > 0 ? <ScanLine size={18} /> : <CheckCircle2 size={18} />}
					</Box>
					<Box>
						<Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: colors.text }}>
							Finished but not scanned
						</Typography>
						<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle, mt: 0.25 }}>
							Bag transit grace ≤ {UNSCANNED_HEALTHY_HOURS}h is healthy (orange). Beyond that = worker
							likely missed the scan (red, follow up).
						</Typography>
					</Box>
				</Stack>
				<Stack direction='row' gap={1} flexShrink={0}>
					<Pill color={OVERDUE_PILL}>
						<AlertTriangle size={12} style={{ marginRight: 4 }} />
						{overdue} overdue
					</Pill>
					<Pill color={HEALTHY_PILL}>{healthy} in transit</Pill>
				</Stack>
			</Stack>
			{rows.length === 0 ? (
				<Typography sx={{ fontSize: '0.85rem', color: colors.textSubtle, py: 1 }}>
					Every finished MO is accounted for. Nice.
				</Typography>
			) : (
				<SortableTable
					rows={rows}
					columns={columns}
					getRowId={(r) => `${r.mo}-${r.machine_id}`}
					defaultSort={{ key: 'hours', direction: 'desc' }}
					maxHeight={360}
					emptyMessage='No unscanned MOs.'
					highlightRow={(r) => r.severity === 'overdue'}
				/>
			)}
		</Card>
	);
};

const LookbackView: React.FC<Props> = ({ data, now }) => {
	const [window, setWindow] = useState<LookbackWindow>('24h');
	const view = useMemo(() => buildLookback(data, now, window), [data, now, window]);
	const unscanned = useMemo(() => buildUnscanned(data, now), [data, now]);

	const columns: SortableColumn<LookbackBucket>[] = [
		{
			key: 'machine_id',
			header: 'Machine',
			width: 130,
			sortValue: (r) => r.machine_id,
			render: (r) => (
				<Typography
					sx={{
						fontFamily: 'JetBrains Mono, monospace',
						fontSize: '0.85rem',
						fontWeight: 600,
						color: colors.text,
					}}
				>
					{r.machine_id}
				</Typography>
			),
		},
		{
			key: 'mosCompleted',
			header: 'MOs done',
			align: 'right',
			width: 110,
			sortValue: (r) => r.mosCompleted,
			render: (r) => formatNumber(r.mosCompleted),
		},
		{
			key: 'unscannedInWindow',
			header: 'Unscanned',
			align: 'right',
			width: 110,
			sortValue: (r) => r.mos.filter((m) => !m.isScanned).length,
			render: (r) => {
				const n = r.mos.filter((m) => !m.isScanned).length;
				if (n === 0) return <Typography sx={{ color: colors.textFaint, fontSize: '0.85rem' }}>—</Typography>;
				return <Pill color={UNSCANNED_PILL}>{n}</Pill>;
			},
		},
		{
			key: 'qtyProduced',
			header: 'Pairs produced',
			align: 'right',
			width: 150,
			sortValue: (r) => r.qtyProduced,
			render: (r) => (
				<Typography sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', fontSize: '0.85rem' }}>
					{formatNumber(r.qtyProduced)}
				</Typography>
			),
		},
		{
			key: 'runMinutes',
			header: 'Run time',
			align: 'right',
			width: 120,
			sortValue: (r) => r.runMinutes,
			render: (r) => formatHours(r.runMinutes),
		},
		{
			key: 'changeovers',
			header: 'Changeovers',
			align: 'right',
			width: 140,
			sortValue: (r) => r.changeovers,
			render: (r) =>
				r.changeovers === 0 ? (
					<Typography sx={{ color: colors.textFaint, fontSize: '0.85rem' }}>—</Typography>
				) : (
					<Pill
						color={
							r.changeovers >= 5
								? changeoverKindColors.size
								: r.changeovers >= 2
									? changeoverKindColors.color
									: undefined
						}
					>
						{r.changeovers}
					</Pill>
				),
		},
	];

	return (
		<>
			<PageHeader
				eyebrow='Lookback'
				title='What the floor produced'
				subtitle={`From ${formatDateTime(view.windowStart)} → ${formatDateTime(now)}.`}
				right={<Segmented value={window} onChange={setWindow} options={WINDOW_OPTIONS} />}
			/>

			<Stack direction='row' gap={2} flexWrap='wrap' mb={3}>
				<Stat
					label='MOs completed'
					value={formatNumber(view.totals.mosCompleted)}
					accent='success'
					icon={<ListChecks size={15} />}
				/>
				<Stat
					label='Pairs produced'
					value={formatNumber(view.totals.qtyProduced)}
					accent='success'
					icon={<Package size={15} />}
					hint='Sum of ordered_qty from finished MOs'
				/>
				<Stat
					label='Run time'
					value={formatHours(view.totals.runMinutes)}
					accent='default'
					icon={<Clock size={15} />}
				/>
				<Stat
					label='Changeovers'
					value={formatNumber(view.totals.changeovers)}
					accent='warning'
					icon={<RefreshCcw size={15} />}
					hint={
						<Stack direction='row' gap={0.75} flexWrap='wrap'>
							<Pill color={changeoverKindColors.size}>{view.totals.changeoverByKind.size} size</Pill>
							<Pill color={changeoverKindColors.color}>{view.totals.changeoverByKind.color} color</Pill>
							<Pill color={changeoverKindColors.style}>{view.totals.changeoverByKind.style} style</Pill>
						</Stack>
					}
				/>
				<Stat
					label='Active machines'
					value={formatNumber(view.totals.machinesActive)}
					accent='info'
					icon={<Hourglass size={15} />}
					hint='Had at least one event in the window'
				/>
			</Stack>

			<UnscannedSummary rows={unscanned} />

			<Box mb={1.5}>
				<Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: colors.text, mb: 0.5 }}>
					Per-machine breakdown
				</Typography>
				<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle }}>
					Click a row to expand and see the finished MOs in this window. Sort by clicking a column header.
				</Typography>
			</Box>

			<SortableTable
				rows={view.rows}
				columns={columns}
				getRowId={(r) => r.machine_id}
				defaultSort={{ key: 'qtyProduced', direction: 'desc' }}
				maxHeight={620}
				emptyMessage='No machine activity in this window.'
				getExpandedContent={(r) => <ExpandedMoList mos={r.mos} />}
			/>

			<Typography sx={{ fontSize: '0.72rem', color: colors.textFaint, mt: 1.5 }}>
				Sources: <code>df_finished_mo</code> (MO completion + qty) · <code>df_schedule_final</code> (run / changeover events
				with end_time inside the window) · <code>df_scanned_records</code> (worker scan log; missing rows = unscanned).
			</Typography>
		</>
	);
};

export default LookbackView;
