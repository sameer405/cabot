import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { colors } from '../styles';

interface Props {
	eyebrow?: string;
	title: string;
	subtitle?: React.ReactNode;
	right?: React.ReactNode;
}

const PageHeader: React.FC<Props> = ({ eyebrow, title, subtitle, right }) => (
	<Stack
		direction='row'
		alignItems='flex-end'
		justifyContent='space-between'
		flexWrap='wrap'
		gap={2}
		mb={3}
	>
		<Stack gap={0.5} sx={{ minWidth: 0 }}>
			{eyebrow ? (
				<Typography
					sx={{
						fontSize: '0.7rem',
						fontWeight: 600,
						color: colors.textFaint,
						textTransform: 'uppercase',
						letterSpacing: '0.08em',
					}}
				>
					{eyebrow}
				</Typography>
			) : null}
			<Typography
				sx={{
					fontSize: '1.6rem',
					fontWeight: 700,
					letterSpacing: '-0.02em',
					color: colors.text,
					lineHeight: 1.15,
				}}
			>
				{title}
			</Typography>
			{subtitle ? (
				<Typography sx={{ fontSize: '0.85rem', color: colors.textSubtle, lineHeight: 1.45 }}>
					{subtitle}
				</Typography>
			) : null}
		</Stack>
		{right ? <Box sx={{ flexShrink: 0 }}>{right}</Box> : null}
	</Stack>
);

export default PageHeader;
