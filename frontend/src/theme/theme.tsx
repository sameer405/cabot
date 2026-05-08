import { createTheme } from '@mui/material/styles';
import { MuiTabs, MuiDatePicker, MuiStepper } from './components';
declare module '@mui/material/styles' {
	interface Palette {
		tabsColor?: {
			main: string;
			light: string;
		};
	}
	interface PaletteOptions {
		tabsColor?: {
			main: string;
			light: string;
		};
	}
}

const lightTheme = createTheme({
	palette: {
		mode: 'light',
		primary: {
			main: 'rgb(2, 31, 82)',
		},
		secondary: {
			main: 'rgb(240, 242, 246)',
		},
		background: {
			default: 'rgb(234, 233, 233)',
			paper: 'rgb(208, 208, 208)',
		},
		text: {
			primary: 'rgb(49, 51, 63)',
			secondary: 'rgb(0, 0, 0)',
		},
		error: {
			main: 'rgb(255, 74, 74)',
		},
		warning: {
			main: 'rgb(255, 193, 7)',
		},
		info: {
			main: 'rgb(0, 123, 255)',
		},
		success: {
			main: 'rgb(40, 167, 69)',
		},
		divider: 'rgb(224, 224, 224)',
		action: {
			active: 'rgb(240, 242, 246)',
			disabled: 'rgb(204, 204, 204)',
			hover: 'rgb(240, 242, 246)',
		},
		tabsColor: {
			main: 'rgb(70, 70, 181)',
			light: 'rgb(231, 231, 255)',
		},
	},
	typography: {
		fontFamily: ['"Source Sans 3"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'].join(','),
	},
	components: {
		...MuiTabs,
		...MuiDatePicker,
		...MuiStepper,
	},
});

const darkTheme = createTheme({
	palette: {
		mode: 'dark',
		primary: {
			main: 'rgb(251, 251, 251)',
		},
		secondary: {
			main: 'rgb(38, 39, 48)',
		},
		background: {
			default: 'rgb(14, 16, 23)',
			paper: 'rgb(63, 64, 75)',
		},
		text: {
			primary: 'rgb(250, 250, 250)',
			secondary: 'rgb(215, 215, 215)',
		},
		error: {
			main: 'rgb(255, 74, 74)',
		},
		warning: {
			main: 'rgb(255, 193, 7)',
		},
		info: {
			main: 'rgb(0, 123, 255)',
		},
		success: {
			main: 'rgb(40, 167, 69)',
		},
		divider: 'rgb(51, 51, 51)',
		action: {
			active: 'rgb(38, 39, 48)',
			disabled: 'rgb(102, 102, 102)',
			hover: 'rgb(38, 39, 48)',
		},
		tabsColor: {
			main: 'rgb(70, 70, 181)',
			light: 'rgb(231, 231, 255)',
		},
	},
	typography: {
		fontFamily: ['"Source Sans 3"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'].join(','),
	},
	components: {
		...MuiTabs,
		...MuiDatePicker,
		...MuiStepper,
	},
});

export { lightTheme, darkTheme };
