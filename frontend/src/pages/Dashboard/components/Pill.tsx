import React from 'react';
import { Box } from '@mui/material';

interface Props {
	color?: { fg: string; bg: string; border?: string };
	children: React.ReactNode;
	dense?: boolean;
}

const Pill: React.FC<Props> = ({ color, children, dense = false }) => (
	<Box
		component='span'
		sx={{
			display: 'inline-flex',
			alignItems: 'center',
			gap: 0.5,
			px: dense ? 0.75 : 1,
			py: dense ? 0.15 : 0.3,
			borderRadius: 999,
			fontSize: dense ? '0.65rem' : '0.7rem',
			fontWeight: 600,
			lineHeight: 1.2,
			letterSpacing: '0.02em',
			color: color?.fg ?? '#525252',
			bgcolor: color?.bg ?? '#f5f5f5',
			border: color?.border ? `1px solid ${color.border}` : '1px solid transparent',
			whiteSpace: 'nowrap',
		}}
	>
		{children}
	</Box>
);

export default Pill;
