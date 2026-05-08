import React from 'react';
import { Typography, Box, useTheme } from '@mui/material';
import Carousel from './components/Carousel';
import ProjectInfo from './components/ProjectInfo';
import BasicStats from './components/BasicStats';
import CapacityTreemaps from './components/CapacityTreemaps';
import ABCAnalysis from './components/ABCAnalysis';

const Overview: React.FC = () => {
	const theme = useTheme();

	return (
		<Box
			sx={{
				boxShadow: '0px 4px 4px rgba(0, 0, 0, 0.25)',
				borderTopLeftRadius: '12px',
				borderTopRightRadius: '12px',
				borderBottomLeftRadius: '12px',
				borderBottomRightRadius: '12px',
				minHeight: '100vh',
				p: 4,
			}}
			bgcolor='background.paper'
		>
			{/* Título e Subtítulo */}
			<Box mb={4}>
				<Typography
					variant='h4'
					component='h1'
					fontWeight={700}
					color={theme.palette.text.primary}
					mb={3}
					sx={{
						backgroundClip: 'text',
						WebkitBackgroundClip: 'text',
					}}
				>
					RapidCanvas AI Solutions
				</Typography>
				<Typography
					variant='h5'
					component='h2'
					color={theme.palette.text.secondary}
					fontWeight={400}
					sx={{
						opacity: 0.8,
					}}
				>
					End-to-end, AI-powered production scheduling solutions
				</Typography>
			</Box>

			{/* Carousel com mais espaço */}
			<Box mb={6}>
				<Carousel />
			</Box>

			{/* Informações do Projeto */}
			<ProjectInfo />

			{/* Basic Stats */}
			<BasicStats />

			{/* Capacity Treemaps */}
			<CapacityTreemaps />

			{/* ABC Analysis */}
			<ABCAnalysis />
		</Box>
	);
};

export default Overview;
