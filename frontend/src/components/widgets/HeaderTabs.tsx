import React from 'react';
import { Box, Tabs as MuiTabs, Tab } from '@mui/material';

const a11yProps = (index: number) => ({
	id: `dataapp-tab-${index}`,
	'aria-controls': `dataapp-tabpanel-${index}`,
});

interface HeaderTabsProps {
	value: number;
	handleChange: (event: React.SyntheticEvent, newValue: number) => void;
	tabs: { name: string; linkTo: string }[];
}

const HeaderTabs: React.FC<HeaderTabsProps> = ({ value, handleChange, tabs }) => (
	<Box
		sx={{
			display: 'flex',
			width: '100%',
			justifyContent: 'space-between',
			alignItems: 'center',
			textAlign: 'center',
			borderRadius: '38px',
		}}
	>
		<MuiTabs
			value={value}
			onChange={handleChange}
			sx={{
				width: '100%',
				px: 1,
				height: '50px',
				bgcolor: 'rgb(255, 255, 255)',
				borderRadius: '38px',
				alignItems: 'center',
			}}
			slotProps={{ indicator: { style: { backgroundColor: 'transparent' } } }}
		>
			{tabs.map((tab, index) => (
				<Tab
					key={index}
					disableRipple
					label={tab.name}
					{...a11yProps(index)}
					sx={{
						fontWeight: 500,
						fontSize: '0.9rem',
						height: '30px',
						borderRadius: '38px',
						color: value === index ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)',
						bgcolor: value === index ? 'rgb(70, 70, 181)' : 'rgb(255, 255, 255)',
						transition: 'all 0.3s ease',
						'&.Mui-selected': {
							backgroundColor: 'rgb(70, 70, 181) !important',
							color: 'rgb(255, 255, 255) !important',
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

export default HeaderTabs;
