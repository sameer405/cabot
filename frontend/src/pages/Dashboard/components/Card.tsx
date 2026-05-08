import React from 'react';
import { Box, BoxProps } from '@mui/material';
import { colors, radii, shadows } from '../styles';

interface CardProps extends BoxProps {
	hover?: boolean;
	pad?: number | string;
}

const Card: React.FC<CardProps> = ({ hover = false, pad = 3, children, sx, ...rest }) => (
	<Box
		{...rest}
		sx={{
			bgcolor: colors.surface,
			border: `1px solid ${colors.border}`,
			borderRadius: `${radii.lg}px`,
			boxShadow: shadows.sm,
			p: pad,
			transition: 'box-shadow 160ms ease, transform 160ms ease, border-color 160ms ease',
			...(hover
				? {
						'&:hover': {
							boxShadow: shadows.md,
							borderColor: colors.borderStrong,
						},
					}
				: {}),
			...sx,
		}}
	>
		{children}
	</Box>
);

export default Card;
