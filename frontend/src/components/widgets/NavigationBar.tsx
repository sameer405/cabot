import React, { useState, useEffect } from 'react';
import { Stack, useTheme, Divider, Box } from '@mui/material';
import { useNavigate, useLocation } from 'react-router-dom';
import { HEADER_TABS } from '../../utils/constants';
import { ScheduleSite, persistScheduleSite } from '../../utils/scheduleLocation';
import RapidCanvasLogo from '../../images/LogoVector.svg';
import HeaderTabs from './HeaderTabs';
import CabotLogo from '../../images/Cabot_Hosiery_Mills_logo_transparent.png';

interface Props {}

const NavigationBar: React.FC<Props> = () => {
	const theme = useTheme();
	const navigate = useNavigate();
	const location = useLocation();

	const pathSegment = location.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
	const tabIndexFromPath = HEADER_TABS.findIndex((tab) => tab.linkTo === pathSegment);

	const [headerTabToShow, setHeaderTabToShow] = useState<number>(tabIndexFromPath >= 0 ? tabIndexFromPath : 0);

	useEffect(() => {
		if (tabIndexFromPath >= 0) {
			setHeaderTabToShow(tabIndexFromPath);
		}
	}, [tabIndexFromPath]);

	const handleHeaderTabChange = (_: React.SyntheticEvent, newValue: number) => {
		setHeaderTabToShow(newValue);
		const linkTo = HEADER_TABS[newValue].linkTo;
		if (linkTo === ScheduleSite.Northfield || linkTo === ScheduleSite.Waterbury) {
			persistScheduleSite(linkTo);
		}
		navigate(`/${linkTo}`);
	};

	return (
		<Stack direction='column' gap={2} bgcolor={theme.palette.background.default} p='18px 18px 0px'>
			<Box position='relative' width='100%' display='flex' alignItems='center' justifyContent='space-between'>
				<Box display='flex' alignItems='center'>
					<img
						src={CabotLogo}
						alt='Cabot Hosiery Mills Logo'
						height='30px'
						width='270px'
						style={{
							borderRadius: '8px',
							backgroundColor: 'transparent',
							filter:
								theme.palette.mode === 'dark'
									? 'drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1))'
									: 'none',
						}}
					/>
				</Box>

				<Box position='absolute' left='50%' sx={{ transform: 'translateX(-50%)' }}>
					<HeaderTabs value={headerTabToShow} handleChange={handleHeaderTabChange} tabs={HEADER_TABS} />
				</Box>

				<Box>
					<img
						src={RapidCanvasLogo}
						alt='RapidCanvas Logo'
						height='40px'
						width='180px'
						style={{
							borderRadius: '8px',
							filter:
								theme.palette.mode === 'dark'
									? 'drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1)) drop-shadow(0 0 0.5px rgba(255, 255, 255, 1))'
									: 'none',
						}}
					/>
				</Box>
			</Box>

			<Divider sx={{ width: '100%', borderColor: theme.palette.divider }} />
		</Stack>
	);
};

export default NavigationBar;
