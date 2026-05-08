import React, { useEffect, useMemo, useState } from 'react';
import { Box, Stack, Typography, Button } from '@mui/material';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Sidebar from './layout/Sidebar';
import { useDashboardData } from './useDashboardData';
import { DashboardSite, SITE_LABEL } from './types';
import { computeDataNow, formatDateTime } from './dashboardUtils';
import LookbackView from './views/LookbackView';
import NowView from './views/NowView';
import FutureView from './views/FutureView';
import { colors, fontFamily } from './styles';

const SITE_STORAGE_KEY = 'cabot.chm.dashboardSite';
const COLLAPSED_STORAGE_KEY = 'cabot.chm.dashboardSidebarCollapsed';

const getInitialSite = (): DashboardSite => {
	try {
		const v = localStorage.getItem(SITE_STORAGE_KEY);
		if (v === 'northfield' || v === 'waterbury') return v;
	} catch {
		/* ignore */
	}
	return 'northfield';
};

const getInitialCollapsed = (): boolean => {
	try {
		return localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
	} catch {
		return false;
	}
};

const DashboardPage: React.FC = () => {
	const [site, setSite] = useState<DashboardSite>(getInitialSite);
	const [collapsed, setCollapsed] = useState<boolean>(getInitialCollapsed);
	const { data, isLoading, isError, error, refetch, isFetching } = useDashboardData(site);

	useEffect(() => {
		try {
			localStorage.setItem(SITE_STORAGE_KEY, site);
		} catch {
			/* ignore */
		}
	}, [site]);

	useEffect(() => {
		try {
			localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
		} catch {
			/* ignore */
		}
	}, [collapsed]);

	const now = useMemo(() => (data ? computeDataNow(data) : new Date()), [data]);

	return (
		<Box
			sx={{
				display: 'flex',
				height: 'calc(100vh - 75px)',
				bgcolor: colors.bg,
				fontFamily: fontFamily.sans,
				color: colors.text,
			}}
		>
			<Sidebar
				collapsed={collapsed}
				onToggleCollapsed={() => setCollapsed((v) => !v)}
				site={site}
				onSiteChange={setSite}
			/>

			<Box
				component='main'
				sx={{
					flex: 1,
					minWidth: 0,
					overflowY: 'auto',
					px: { xs: 3, md: 5 },
					py: { xs: 3, md: 4 },
				}}
			>
				{/* Top status row */}
				<Stack
					direction='row'
					alignItems='center'
					justifyContent='space-between'
					sx={{ mb: 2 }}
					flexWrap='wrap'
					gap={1}
				>
					<Typography
						sx={{
							fontSize: '0.72rem',
							fontWeight: 600,
							color: colors.textFaint,
							textTransform: 'uppercase',
							letterSpacing: '0.1em',
						}}
					>
						{SITE_LABEL[site]} ·{' '}
						<Box component='span' sx={{ color: colors.textMuted }}>
							data as of {data ? formatDateTime(now) : '…'}
						</Box>
					</Typography>
					{isFetching && data ? (
						<Stack direction='row' alignItems='center' gap={0.75} sx={{ color: colors.textSubtle }}>
							<Loader2 size={12} className='spin' />
							<Typography sx={{ fontSize: '0.7rem', fontWeight: 600 }}>refreshing</Typography>
						</Stack>
					) : null}
				</Stack>

				{isLoading ? <LoadingState /> : null}

				{isError ? (
					<Box
						sx={{
							p: 4,
							border: `1px solid ${colors.errorBorder}`,
							borderRadius: 3,
							bgcolor: colors.errorBg,
							color: colors.error,
						}}
					>
						<Typography sx={{ fontWeight: 700, mb: 1, color: colors.error }}>
							Failed to load dashboard data
						</Typography>
						<Typography sx={{ fontSize: '0.85rem', color: colors.textMuted, mb: 2 }}>
							{(error as Error)?.message ?? 'unknown error'}
						</Typography>
						<Button
							variant='outlined'
							onClick={() => refetch()}
							sx={{
								textTransform: 'none',
								borderColor: colors.error,
								color: colors.error,
							}}
						>
							Retry
						</Button>
					</Box>
				) : null}

				{data ? (
					<Routes>
						<Route index element={<Navigate to='lookback' replace />} />
						<Route path='lookback' element={<LookbackView data={data} now={now} />} />
						<Route path='now' element={<NowView data={data} now={now} />} />
						<Route path='future' element={<FutureView data={data} now={now} />} />
						<Route path='*' element={<Navigate to='lookback' replace />} />
					</Routes>
				) : null}
			</Box>

			<style>{`
				@keyframes dashboard-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
				.spin { animation: dashboard-spin 1.1s linear infinite; }
			`}</style>
		</Box>
	);
};

const LoadingState: React.FC = () => (
	<Stack alignItems='center' justifyContent='center' sx={{ py: 10, color: colors.textSubtle }}>
		<Loader2 size={20} className='spin' />
		<Typography sx={{ fontSize: '0.85rem', fontWeight: 600, mt: 1.5 }}>Loading site data…</Typography>
	</Stack>
);

export default DashboardPage;
