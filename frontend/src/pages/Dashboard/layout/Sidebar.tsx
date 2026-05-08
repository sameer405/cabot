import React from 'react';
import { Box, Stack, Tooltip, Typography, ButtonBase } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import {
	History,
	Activity,
	CalendarClock,
	PanelLeftClose,
	PanelLeftOpen,
	Factory,
} from 'lucide-react';
import { colors, radii } from '../styles';
import { DashboardSite, SITE_LABEL } from '../types';

interface SidebarProps {
	collapsed: boolean;
	onToggleCollapsed: () => void;
	site: DashboardSite;
	onSiteChange: (s: DashboardSite) => void;
}

const NAV_ITEMS = [
	{ key: 'lookback', label: 'Lookback', icon: History, hint: 'Past 24h / 3d / 7d' },
	{ key: 'now', label: 'Now', icon: Activity, hint: 'Live floor state' },
	{ key: 'future', label: 'Future', icon: CalendarClock, hint: 'Upcoming + idle capacity' },
] as const;

const SIDEBAR_W_EXPANDED = 240;
const SIDEBAR_W_COLLAPSED = 68;

const Sidebar: React.FC<SidebarProps> = ({ collapsed, onToggleCollapsed, site, onSiteChange }) => {
	const navigate = useNavigate();
	const location = useLocation();

	const activeKey = (() => {
		const m = location.pathname.match(/\/dashboard\/(\w+)/);
		return m?.[1] ?? 'lookback';
	})();

	return (
		<Box
			component='aside'
			sx={{
				width: collapsed ? SIDEBAR_W_COLLAPSED : SIDEBAR_W_EXPANDED,
				minWidth: collapsed ? SIDEBAR_W_COLLAPSED : SIDEBAR_W_EXPANDED,
				transition: 'width 220ms cubic-bezier(0.22, 1, 0.36, 1), min-width 220ms cubic-bezier(0.22, 1, 0.36, 1)',
				bgcolor: colors.surface,
				borderRight: `1px solid ${colors.border}`,
				display: 'flex',
				flexDirection: 'column',
				py: 2,
				px: collapsed ? 1.25 : 2,
				gap: 2,
				overflow: 'hidden',
			}}
		>
			{/* Brand */}
			<Stack direction='row' alignItems='center' gap={1.25} sx={{ px: collapsed ? 0 : 0.5 }}>
				<Box
					sx={{
						width: 32,
						height: 32,
						borderRadius: `${radii.md}px`,
						bgcolor: colors.text,
						color: colors.surface,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						fontWeight: 800,
						fontSize: '0.95rem',
						letterSpacing: '-0.04em',
						flexShrink: 0,
					}}
				>
					CH
				</Box>
				{!collapsed ? (
					<Stack>
						<Typography sx={{ fontSize: '0.85rem', fontWeight: 700, lineHeight: 1.1, color: colors.text }}>
							Plant Floor
						</Typography>
						<Typography sx={{ fontSize: '0.7rem', color: colors.textSubtle, lineHeight: 1.1 }}>
							Cabot Hosiery Mills
						</Typography>
					</Stack>
				) : null}
			</Stack>

			{/* Site selector */}
			<Stack gap={0.5}>
				{!collapsed ? (
					<Typography
						sx={{
							fontSize: '0.65rem',
							fontWeight: 600,
							color: colors.textFaint,
							textTransform: 'uppercase',
							letterSpacing: '0.08em',
							px: 0.5,
						}}
					>
						Facility
					</Typography>
				) : null}
				{(['northfield', 'waterbury'] as DashboardSite[]).map((s) => {
					const active = s === site;
					return (
						<Tooltip
							key={s}
							title={collapsed ? SITE_LABEL[s] : ''}
							placement='right'
							arrow
						>
							<ButtonBase
								onClick={() => onSiteChange(s)}
								sx={{
									justifyContent: 'flex-start',
									gap: 1.25,
									px: collapsed ? 0 : 1,
									py: 0.85,
									borderRadius: `${radii.md}px`,
									border: `1px solid ${active ? colors.text : 'transparent'}`,
									bgcolor: active ? colors.text : 'transparent',
									color: active ? colors.surface : colors.textMuted,
									transition: 'all 140ms ease',
									width: '100%',
									justifyItems: collapsed ? 'center' : 'flex-start',
									'&:hover': {
										bgcolor: active ? colors.text : colors.surfaceMuted,
										color: active ? colors.surface : colors.text,
									},
								}}
							>
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										width: collapsed ? '100%' : 28,
										flexShrink: 0,
									}}
								>
									<Factory size={16} strokeWidth={2} />
								</Box>
								{!collapsed ? (
									<Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>
										{SITE_LABEL[s]}
									</Typography>
								) : null}
							</ButtonBase>
						</Tooltip>
					);
				})}
			</Stack>

			{/* Nav */}
			<Stack gap={0.5} sx={{ flex: 1 }}>
				{!collapsed ? (
					<Typography
						sx={{
							fontSize: '0.65rem',
							fontWeight: 600,
							color: colors.textFaint,
							textTransform: 'uppercase',
							letterSpacing: '0.08em',
							px: 0.5,
						}}
					>
						Sections
					</Typography>
				) : null}
				{NAV_ITEMS.map((item) => {
					const Icon = item.icon;
					const active = activeKey === item.key;
					return (
						<Tooltip
							key={item.key}
							title={collapsed ? item.label : ''}
							placement='right'
							arrow
						>
							<ButtonBase
								onClick={() => navigate(`/dashboard/${item.key}`)}
								sx={{
									justifyContent: 'flex-start',
									gap: 1.25,
									px: collapsed ? 0 : 1,
									py: 0.95,
									borderRadius: `${radii.md}px`,
									bgcolor: active ? colors.surfaceMuted : 'transparent',
									color: active ? colors.text : colors.textMuted,
									width: '100%',
									transition: 'all 140ms ease',
									position: 'relative',
									'&:hover': {
										bgcolor: colors.surfaceMuted,
										color: colors.text,
									},
								}}
							>
								{active && !collapsed ? (
									<Box
										sx={{
											position: 'absolute',
											left: 0,
											top: 8,
											bottom: 8,
											width: 2,
											bgcolor: colors.text,
											borderRadius: 999,
										}}
									/>
								) : null}
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										width: collapsed ? '100%' : 28,
										flexShrink: 0,
									}}
								>
									<Icon size={17} strokeWidth={active ? 2.4 : 2} />
								</Box>
								{!collapsed ? (
									<Stack alignItems='flex-start' sx={{ minWidth: 0 }}>
										<Typography sx={{ fontSize: '0.88rem', fontWeight: active ? 700 : 600, lineHeight: 1.2 }}>
											{item.label}
										</Typography>
										<Typography
											sx={{
												fontSize: '0.7rem',
												color: colors.textFaint,
												lineHeight: 1.2,
												whiteSpace: 'nowrap',
												overflow: 'hidden',
												textOverflow: 'ellipsis',
												maxWidth: 170,
											}}
										>
											{item.hint}
										</Typography>
									</Stack>
								) : null}
							</ButtonBase>
						</Tooltip>
					);
				})}
			</Stack>

			{/* Collapse */}
			<Tooltip title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} placement='right' arrow>
				<ButtonBase
					onClick={onToggleCollapsed}
					sx={{
						justifyContent: collapsed ? 'center' : 'flex-start',
						gap: 1.25,
						px: collapsed ? 0 : 1,
						py: 0.85,
						borderRadius: `${radii.md}px`,
						color: colors.textMuted,
						width: '100%',
						transition: 'all 140ms ease',
						borderTop: `1px solid ${colors.border}`,
						pt: 1.5,
						mt: 'auto',
						'&:hover': {
							color: colors.text,
						},
					}}
				>
					{collapsed ? (
						<PanelLeftOpen size={16} strokeWidth={2} />
					) : (
						<>
							<PanelLeftClose size={16} strokeWidth={2} />
							<Typography sx={{ fontSize: '0.78rem', fontWeight: 600 }}>Collapse</Typography>
						</>
					)}
				</ButtonBase>
			</Tooltip>
		</Box>
	);
};

export default Sidebar;
