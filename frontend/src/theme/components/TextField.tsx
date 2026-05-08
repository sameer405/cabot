import { Components, Theme } from '@mui/material';

export const MuiTextField: Components<Omit<Theme, 'components'>> = {
	MuiInputBase: {
		styleOverrides: {
			root: { padding: '0px' },
		},
	},
	MuiOutlinedInput: {
		styleOverrides: {
			root: {
				color: '#003656',
			},
		},
	},
};
