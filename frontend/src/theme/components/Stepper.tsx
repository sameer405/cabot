import { Components, Theme } from '@mui/material';

export const MuiStepper: Components<Omit<Theme, 'components'>> = {
	MuiStepLabel: {
		styleOverrides: {
			root: { padding: 0 },
			label: {
				color: '#000',
				'&.Mui-active': { color: '#4646B5' },
			},
		},
	},
	MuiStepConnector: {
		styleOverrides: {
			line: {
				borderColor: '#4646B5',
			},
			lineVertical: {
				borderLeftStyle: 'dotted',
				borderLeftWidth: '2px',
			},
			lineHorizontal: {
				borderTop: 'dotted',
				borderTopWidth: '2px',
			},
		},
	},
};
