import React, { useMemo, useState } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { Clock, ListChecks, Package, RefreshCcw, Hourglass } from 'lucide-react';
import PageHeader from '../layout/PageHeader';
import Stat from '../components/Stat';
import Segmented from '../components/Segmented';
import SortableTable, { SortableColumn } from '../components/SortableTable';
import Pill from '../components/Pill';
import { DashboardData, LookbackWindow } from '../types';
import { LookbackBucket, buildLookback, formatDateTime, formatHours, formatNumber } from '../dashboardUtils';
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

const LookbackView: React.FC<Props> = ({ data, now }) => {
	const [window, setWindow] = useState<LookbackWindow>('24h');
	const view = useMemo(() => buildLookback(data, now, window), [data, now, window]);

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

			<Box mb={1.5}>
				<Typography sx={{ fontSize: '0.95rem', fontWeight: 700, color: colors.text, mb: 0.5 }}>
					Per-machine breakdown
				</Typography>
				<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle }}>
					Click a column header to sort. Defaults to most pairs produced.
				</Typography>
			</Box>

			<SortableTable
				rows={view.rows}
				columns={columns}
				getRowId={(r) => r.machine_id}
				defaultSort={{ key: 'qtyProduced', direction: 'desc' }}
				maxHeight={520}
				emptyMessage='No machine activity in this window.'
			/>

			<Typography sx={{ fontSize: '0.72rem', color: colors.textFaint, mt: 1.5 }}>
				Sources: <code>df_finished_mo</code> (MO completion + qty) · <code>df_schedule_final</code> (run / changeover events
				with end_time inside the window).
			</Typography>
		</>
	);
};

export default LookbackView;
