import { Components, Theme } from '@mui/material';

export const MuiTabs: Components<Omit<Theme, 'components'>> = {
	MuiSelect: {
		styleOverrides: {
			root: {
				minHeight: 'auto',
				height: '66px',
				alignItems: 'center',
				backgroundColor: '#48a027',
				WebkitAlignItems: 'flex-end',
			},
		},
	},
};
