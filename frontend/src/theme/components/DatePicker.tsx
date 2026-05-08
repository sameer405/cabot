import { Components, Theme } from '@mui/material';

export const MuiDatePicker: Components<Omit<Theme, 'components'>> = {
	// @ts-ignore
	MuiPickersCalendarHeader: {
		styleOverrides: {
			root: {
				margin: 0,
				paddingTop: '12px',
				paddingBottom: '12px',
				backgroundColor: '#F0F2F6',
			},
		},
	},
	MuiDayCalendar: {
		styleOverrides: {
			header: {
				backgroundColor: '#F0F2F6',
				marginBottom: '4px',
			},
		},
	},
};
