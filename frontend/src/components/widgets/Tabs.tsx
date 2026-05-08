import React from 'react';
import { Box, Tabs as MuiTabs, Tab, useTheme } from '@mui/material';

const a11yProps = (index: number) => ({
	id: `dataapp-tab-${index}`,
	'aria-controls': `dataapp-tabpanel-${index}`,
});

interface Props {
	value: number;
	handleChange: (event: React.SyntheticEvent, newValue: number) => void;
	tabs: { name: string; linkTo: string }[];
}

const Tabs: React.FC<Props> = ({ value, handleChange, tabs }) => {
	const theme = useTheme();

	return (
		<Box
			sx={{
				borderBottom: `2px solid ${theme.palette.background.paper}`,
				bgcolor: theme.palette.background.default,
			}}
		>
			<MuiTabs
				value={value}
				onChange={handleChange}
				variant='fullWidth'
				sx={{
					pt: -1,
					height: '55px',
					borderTopRightRadius: '12px',
					borderTopLeftRadius: '12px',
					boxShadow: '0px 4px 4px rgba(0, 0, 0, 0.25)',
					bgcolor: 'white',
				}}
				TabIndicatorProps={{ style: { backgroundColor: 'transparent' } }}
			>
				{tabs.map((tab, index) => (
					<Tab
						key={index}
						disableRipple
						label={tab.name}
						{...a11yProps(index)}
						sx={{
							fontWeight: 500,
							fontSize: '1rem',
							borderRadius: '0px',
							color: value === index ? 'rgb(70, 70, 181)' : 'rgb(0, 0, 0)',
							bgcolor: value === index ? 'rgb(70, 70, 181)' : 'rgb(255, 255, 255)',
							transition: 'all 0.3s ease',
							'&.Mui-selected': {
								backgroundColor: 'rgb(231, 231, 255)!important',
								color: 'rgb(70, 70, 181)!important',
							},
							'&:hover': {
								color: value === index ? 'rgb(255, 255, 255)' : 'rgb(70, 70, 181)',
							},
						}}
					/>
				))}
			</MuiTabs>
		</Box>
	);
};

export default Tabs;
