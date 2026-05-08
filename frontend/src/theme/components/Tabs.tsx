import { Components, Theme } from '@mui/material';

export const MuiTabs: Components<Omit<Theme, 'components'>> = {
	MuiTabs: {
		styleOverrides: {
			root: ({ theme }) => ({
				minHeight: 'auto',
				height: '66px',
				alignItems: 'center',
				backgroundColor: theme.palette.primary.main,
				WebkitAlignItems: 'flex-end',
			}),
			indicator: ({ theme }) => ({
				backgroundColor: theme.palette.background.default,
			}),
		},
	},
	MuiTab: {
		styleOverrides: {
			root: ({ theme }) => ({
				textTransform: 'capitalize',
				color: theme.palette.background.default,
				minHeight: 'auto',
				height: '55px',
				borderRadius: '16px 16px 0 0',
				fontSize: '16px',
				padding: '20px',
				'&.Mui-selected': {
					color: theme.palette.text.primary,
					background: theme.palette.background.default,
				},
			}),
		},
	},
};
