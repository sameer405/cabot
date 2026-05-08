import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { colors, radii } from '../styles';

interface StatProps {
	label: string;
	value: React.ReactNode;
	hint?: React.ReactNode;
	trend?: { delta: number; label?: string } | null;
	accent?: 'default' | 'success' | 'warning' | 'error' | 'info';
	icon?: React.ReactNode;
}

const ACCENT_DOT: Record<NonNullable<StatProps['accent']>, string> = {
	default: colors.text,
	success: colors.success,
	warning: colors.warning,
	error: colors.error,
	info: colors.info,
};

const Stat: React.FC<StatProps> = ({ label, value, hint, accent = 'default', icon }) => {
	return (
		<Box
			sx={{
				flex: 1,
				minWidth: 180,
				p: 2.5,
				bgcolor: colors.surface,
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.lg}px`,
				transition: 'border-color 140ms ease',
				'&:hover': { borderColor: colors.borderStrong },
			}}
		>
			<Stack direction='row' alignItems='center' justifyContent='space-between' mb={1}>
				<Stack direction='row' alignItems='center' gap={0.75}>
					<Box
						sx={{
							width: 6,
							height: 6,
							borderRadius: 999,
							bgcolor: ACCENT_DOT[accent],
						}}
					/>
					<Typography
						sx={{
							fontSize: '0.7rem',
							fontWeight: 600,
							color: colors.textMuted,
							textTransform: 'uppercase',
							letterSpacing: '0.06em',
						}}
					>
						{label}
					</Typography>
				</Stack>
				{icon ? <Box sx={{ color: colors.textFaint, display: 'flex' }}>{icon}</Box> : null}
			</Stack>

			<Typography
				sx={{
					fontSize: '1.85rem',
					fontWeight: 700,
					letterSpacing: '-0.02em',
					color: colors.text,
					lineHeight: 1.05,
				}}
			>
				{value}
			</Typography>

			{hint ? (
				<Typography sx={{ fontSize: '0.78rem', color: colors.textSubtle, mt: 1, lineHeight: 1.45 }}>
					{hint}
				</Typography>
			) : null}
		</Box>
	);
};

export default Stat;
