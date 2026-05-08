import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { colors, radii } from '../styles';

interface Option<T extends string> {
	value: T;
	label: React.ReactNode;
	count?: number;
}

interface Props<T extends string> {
	value: T;
	onChange: (v: T) => void;
	options: Option<T>[];
	size?: 'sm' | 'md';
	fullWidth?: boolean;
}

function Segmented<T extends string>({ value, onChange, options, size = 'md', fullWidth = false }: Props<T>) {
	const padY = size === 'sm' ? 0.4 : 0.6;
	const padX = size === 'sm' ? 1.25 : 1.75;
	const fontSize = size === 'sm' ? '0.75rem' : '0.8125rem';

	return (
		<Box
			role='tablist'
			sx={{
				display: 'inline-flex',
				width: fullWidth ? '100%' : 'auto',
				gap: 0.5,
				p: 0.5,
				bgcolor: colors.surfaceMuted,
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.md + 2}px`,
			}}
		>
			{options.map((o) => {
				const active = value === o.value;
				return (
					<ButtonBase
						key={o.value}
						role='tab'
						aria-selected={active}
						onClick={() => onChange(o.value)}
						sx={{
							flex: fullWidth ? 1 : 'unset',
							px: padX,
							py: padY,
							borderRadius: `${radii.md - 1}px`,
							fontFamily: 'inherit',
							fontSize,
							fontWeight: 600,
							lineHeight: 1.2,
							color: active ? colors.text : colors.textMuted,
							bgcolor: active ? colors.surface : 'transparent',
							boxShadow: active ? '0 1px 2px rgba(15,23,42,0.06), 0 0 0 1px rgba(15,23,42,0.04)' : 'none',
							transition: 'background-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
							display: 'inline-flex',
							alignItems: 'center',
							gap: 0.75,
							'&:hover': {
								color: colors.text,
								bgcolor: active ? colors.surface : 'rgba(255,255,255,0.6)',
							},
						}}
					>
						{o.label}
						{typeof o.count === 'number' ? (
							<Box
								component='span'
								sx={{
									fontSize: '0.6875rem',
									fontWeight: 600,
									px: 0.75,
									py: 0.1,
									borderRadius: 999,
									bgcolor: active ? colors.text : 'rgba(0,0,0,0.06)',
									color: active ? colors.surface : colors.textMuted,
									minWidth: 18,
									textAlign: 'center',
								}}
							>
								{o.count}
							</Box>
						) : null}
					</ButtonBase>
				);
			})}
		</Box>
	);
}

export default Segmented;
