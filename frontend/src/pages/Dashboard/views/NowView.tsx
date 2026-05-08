import React, { useMemo, useState } from 'react';
import { Box, Stack, Tooltip, Typography } from '@mui/material';
import { Activity, AlertTriangle, RefreshCcw, Pause, CircleDot } from 'lucide-react';
import PageHeader from '../layout/PageHeader';
import Stat from '../components/Stat';
import Segmented from '../components/Segmented';
import Pill from '../components/Pill';
import { DashboardData } from '../types';
import { NowMachineCard, buildNow, formatDateTime, formatNumber } from '../dashboardUtils';
import { changeoverKindColors, colors, radii, stateColors } from '../styles';

interface Props {
	data: DashboardData;
	now: Date;
}

const STATE_LABEL: Record<NowMachineCard['state'], string> = {
	running: 'Running',
	changeover: 'Changeover',
	down: 'Down',
	idle: 'Idle',
};

type StateFilter = 'all' | NowMachineCard['state'];

const NowView: React.FC<Props> = ({ data, now }) => {
	const view = useMemo(() => buildNow(data), [data]);
	const [filter, setFilter] = useState<StateFilter>('all');

	const visibleCards = useMemo(
		() => (filter === 'all' ? view.cards : view.cards.filter((c) => c.state === filter)),
		[view.cards, filter],
	);

	const utilPct = view.counts.total > 0 ? (view.counts.running / view.counts.total) * 100 : 0;

	return (
		<>
			<PageHeader
				eyebrow='Now'
				title='Live floor state'
				subtitle={
					<>
						Snapshot taken at <strong>{formatDateTime(now)}</strong> · {view.counts.total} machines on
						this site.
					</>
				}
				right={
					<Segmented
						value={filter}
						onChange={setFilter}
						options={[
							{ value: 'all', label: 'All', count: view.counts.total },
							{ value: 'running', label: 'Running', count: view.counts.running },
							{ value: 'changeover', label: 'Changeover', count: view.counts.changeover },
							{ value: 'down', label: 'Down', count: view.counts.down },
							{ value: 'idle', label: 'Idle', count: view.counts.idle },
						]}
					/>
				}
			/>

			<Stack direction='row' gap={2} flexWrap='wrap' mb={3}>
				<Stat
					label='Running'
					value={formatNumber(view.counts.running)}
					accent='success'
					icon={<Activity size={15} />}
					hint={`${utilPct.toFixed(0)}% fleet utilization`}
				/>
				<Stat
					label='In changeover'
					value={formatNumber(view.counts.changeover)}
					accent='warning'
					icon={<RefreshCcw size={15} />}
					hint='Technicians actively engaged'
				/>
				<Stat
					label='Down'
					value={formatNumber(view.counts.down)}
					accent='error'
					icon={<AlertTriangle size={15} />}
					hint='Non-zero machine_status code'
				/>
				<Stat
					label='Idle'
					value={formatNumber(view.counts.idle)}
					accent='default'
					icon={<Pause size={15} />}
					hint='No live MO recorded'
				/>
			</Stack>

			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
					gap: 2,
				}}
			>
				{visibleCards.map((c) => (
					<MachineTile key={c.machine_id} card={c} />
				))}
				{visibleCards.length === 0 ? (
					<Box
						sx={{
							gridColumn: '1 / -1',
							border: `1px dashed ${colors.borderStrong}`,
							borderRadius: `${radii.lg}px`,
							p: 4,
							textAlign: 'center',
							color: colors.textSubtle,
						}}
					>
						No machines in this state.
					</Box>
				) : null}
			</Box>

			<Typography sx={{ fontSize: '0.72rem', color: colors.textFaint, mt: 2.5 }}>
				Sources: <code>machine_status</code> (status code) · <code>df_started_mo</code> (latest 5-min sync) ·{' '}
				<code>df_schedule_final</code> (event_status='running').
			</Typography>
		</>
	);
};

const MachineTile: React.FC<{ card: NowMachineCard }> = ({ card }) => {
	const palette = stateColors[card.state];
	const progress = Math.max(0, Math.min(100, card.progressPct ?? 0));

	const stateIcon =
		card.state === 'running' ? (
			<Activity size={11} strokeWidth={2.4} />
		) : card.state === 'changeover' ? (
			<RefreshCcw size={11} strokeWidth={2.4} />
		) : card.state === 'down' ? (
			<AlertTriangle size={11} strokeWidth={2.4} />
		) : (
			<CircleDot size={11} strokeWidth={2.4} />
		);

	return (
		<Box
			sx={{
				bgcolor: colors.surface,
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.lg}px`,
				p: 2,
				display: 'flex',
				flexDirection: 'column',
				gap: 1.25,
				minHeight: 158,
				position: 'relative',
				overflow: 'hidden',
				transition: 'border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease',
				'&:hover': {
					borderColor: colors.borderStrong,
					boxShadow: '0 4px 12px rgba(15,23,42,0.05)',
				},
			}}
		>
			<Box
				sx={{
					position: 'absolute',
					left: 0,
					top: 0,
					bottom: 0,
					width: 3,
					bgcolor: palette.fg,
				}}
			/>

			<Stack direction='row' alignItems='center' justifyContent='space-between' gap={1}>
				<Stack direction='row' alignItems='center' gap={1}>
					<Typography
						sx={{
							fontFamily: 'JetBrains Mono, monospace',
							fontWeight: 700,
							fontSize: '1rem',
							letterSpacing: '-0.01em',
							color: colors.text,
						}}
					>
						{card.machine_id}
					</Typography>
					<Pill>{card.config}</Pill>
				</Stack>
				<Pill color={palette}>
					{stateIcon}
					{STATE_LABEL[card.state]}
				</Pill>
			</Stack>

			{card.state === 'running' ? (
				<>
					<Stack gap={0.25}>
						<Tooltip title={`MO ${card.currentMo}`} placement='top' arrow>
							<Typography
								sx={{
									fontSize: '0.78rem',
									fontWeight: 600,
									color: colors.text,
									whiteSpace: 'nowrap',
									overflow: 'hidden',
									textOverflow: 'ellipsis',
								}}
							>
								MO {card.currentMo}
								{card.currentSku ? (
									<Box component='span' sx={{ color: colors.textSubtle, fontWeight: 500 }}>
										{' · '}
										{card.currentSku}
									</Box>
								) : null}
							</Typography>
						</Tooltip>
						{card.currentStyle ? (
							<Typography sx={{ fontSize: '0.72rem', color: colors.textSubtle }}>
								{card.currentStyle} · {card.currentColor} · {card.currentSize}
							</Typography>
						) : null}
					</Stack>

					<Box sx={{ mt: 'auto' }}>
						<Stack direction='row' alignItems='baseline' justifyContent='space-between' mb={0.5}>
							<Typography sx={{ fontSize: '0.72rem', color: colors.textMuted, fontWeight: 600 }}>
								{formatNumber(card.completed ?? 0)} / {formatNumber(card.target ?? 0)} prs
							</Typography>
							<Typography
								sx={{
									fontSize: '0.78rem',
									fontWeight: 700,
									color: palette.fg,
									fontVariantNumeric: 'tabular-nums',
								}}
							>
								{progress.toFixed(1)}%
							</Typography>
						</Stack>
						<Box
							sx={{
								width: '100%',
								height: 6,
								borderRadius: 999,
								bgcolor: colors.bgDeep,
								overflow: 'hidden',
								position: 'relative',
							}}
						>
							<Box
								sx={{
									position: 'absolute',
									inset: 0,
									width: `${progress}%`,
									bgcolor: palette.fg,
									transition: 'width 320ms ease',
								}}
							/>
						</Box>
						<Typography sx={{ fontSize: '0.7rem', color: colors.textFaint, mt: 0.75 }}>
							ETA {formatDateTime(card.expectedFinish ?? null)}
						</Typography>
					</Box>
				</>
			) : null}

			{card.state === 'changeover' ? (
				<Stack gap={0.5} sx={{ mt: 'auto' }}>
					<Stack direction='row' alignItems='center' gap={0.75}>
						{card.changeoverType ? (
							<Pill color={changeoverKindColors[card.changeoverType]}>
								{card.changeoverType.toUpperCase()} CHANGE
							</Pill>
						) : null}
					</Stack>
					<Typography sx={{ fontSize: '0.78rem', color: colors.text, fontWeight: 600 }}>
						→ {card.currentSku ?? '—'}
					</Typography>
					{card.currentStyle ? (
						<Typography sx={{ fontSize: '0.72rem', color: colors.textSubtle }}>
							{card.currentStyle} · {card.currentColor} · {card.currentSize}
						</Typography>
					) : null}
				</Stack>
			) : null}

			{card.state === 'down' ? (
				<Stack gap={0.25} sx={{ mt: 'auto' }}>
					<Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: palette.fg }}>
						Status code {card.statusCode ?? '—'}
					</Typography>
					<Typography sx={{ fontSize: '0.72rem', color: colors.textSubtle }}>
						Maintenance / fault — needs planning attention.
					</Typography>
				</Stack>
			) : null}

			{card.state === 'idle' ? (
				<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle, mt: 'auto' }}>
					No live MO recorded · status {card.statusCode ?? '—'}
				</Typography>
			) : null}
		</Box>
	);
};

export default NowView;
