import React from 'react';
import { Box } from '@mui/material';
import LogoTransparent from '../../images/logo_transparent.svg';

interface SpinnerProps {
	size?: 'small' | 'medium' | 'large';
	margin?: string;
}

const Spinner: React.FC<SpinnerProps> = ({ margin = '50px 0px' }) => {
	return (
		<Box
			sx={{
				display: 'flex',
				justifyContent: 'center',
				alignItems: 'center',
				margin,
				'& .logo-spinner': {
					animation: 'logoRotate 1.5s ease-in-out infinite',
					width: 30,
					height: 30,
					filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.3))',
				},
				'@keyframes logoRotate': {
					'0%': {
						transform: 'rotate(0deg) scale(1)',
					},
					'50%': {
						transform: 'rotate(180deg) scale(1.1)',
					},
					'100%': {
						transform: 'rotate(360deg) scale(1)',
					},
				},
			}}
		>
			<img
				src={LogoTransparent}
				alt='RapidCanvas Logo'
				className='logo-spinner'
				style={{
					width: 30,
					height: 30,
				}}
			/>
		</Box>
	);
};

export default Spinner;
