import React, { useState } from 'react';
import { Box, Typography, Card, CardContent, useTheme } from '@mui/material';
import LottieIcon from './LottieIcon';
import { Speed, Flag, AccountTree, Engineering, TrendingUp } from '@mui/icons-material';

// Importar as animações Lottie
import SpeedometerAnimation from '../../../images/Lottie/Speedometer.json';
import TargetAnimation from '../../../images/Lottie/Target.json';
import WorkflowLoadingAnimation from '../../../images/Lottie/WorkflowLoading.json';
import TechnicalIconAnimation from '../../../images/Lottie/TechnicalIcon.json';
import TrophyAnimation from '../../../images/Lottie/trophy.json';

const ProjectInfo: React.FC = () => {
	const theme = useTheme();
	const [hoveredCardIndex, setHoveredCardIndex] = useState<number | null>(null);

	const cardData = [
		{
			title: 'Purpose',
			animationData: SpeedometerAnimation,
			staticIcon: <Speed />,
			content:
				'Boost efficiency by smartly sequencing orders, sharing load across plants, and squeezing the most out of every machine.',
			color: theme.palette.primary.main,
		},
		{
			title: 'Project Goals',
			animationData: TargetAnimation,
			staticIcon: <Flag />,
			content: [
				'Maximize machine utilization & throughput',
				'Prioritize high-value, high-quantity orders first',
				'Coordinate production across Northfield & Waterbury',
				'Balance weekday / weekend capacities',
				'Track progress in real time and prep 60-/120-pair batches ahead',
			],
			color: theme.palette.primary.main,
		},
		{
			title: '5-Phase Workflow',
			animationData: WorkflowLoadingAnimation,
			staticIcon: <AccountTree />,
			content: [
				'Data Prep – load orders & capacity data',
				'Scheduling – rank orders and route to the right site',
				"Daily Planning – fill each day's capacity, minute by minute",
				'Quality Control – flag & fix discrepancies before release',
				'Visualization – dashboards + CSV exports',
			],
			color: theme.palette.primary.main,
		},
		{
			title: 'Technical Highlights',
			animationData: TechnicalIconAnimation,
			staticIcon: <Engineering />,
			content: [
				'Custom priority-based scheduling algorithm',
				'Separate weekday vs. weekend capacity models',
				'Auto-generated CSV schedules for downstream use',
				'Built-in validation for data integrity',
			],
			color: theme.palette.primary.main,
		},
		{
			title: 'Expected Impact',
			animationData: TrophyAnimation,
			staticIcon: <TrendingUp />,
			content: [
				'Higher utilization, shorter lead times',
				'Accurate production forecasts',
				'Smooth multi-plant coordination',
			],
			color: theme.palette.primary.main,
		},
	];

	return (
		<Box sx={{ width: '100%', margin: '0 auto', mt: 4 }}>
			<Typography
				variant='h4'
				component='h2'
				fontWeight={700}
				color={theme.palette.text.primary}
				mb={3}
				sx={{
					backgroundClip: 'text',
					WebkitBackgroundClip: 'text',
				}}
			>
				Project Overview
			</Typography>

			<Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: '1400px', margin: '0 auto' }}>
				{/* Primeira linha - 2 cards */}
				<Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
					{cardData.slice(0, 2).map((card, index) => {
						const isLargeCard = index === 1; // Project Goals

						return (
							<Box
								key={index}
								sx={{
									flex: '1 1 300px',
									maxWidth: '400px',
									minWidth: '300px',
								}}
							>
								<Card
									onMouseEnter={() => setHoveredCardIndex(index)}
									onMouseLeave={() => setHoveredCardIndex(null)}
									sx={{
										height: '100%',
										borderRadius: '16px',
										boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
										transition: 'all 0.3s ease',
										border: `1px solid ${theme.palette.divider}`,
										backgroundColor:
											theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
										'&:hover': {
											boxShadow: `0 16px 48px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.4)' : 'rgba(0, 0, 0, 0.15)'}`,
											borderColor: card.color,
										},
									}}
								>
									<CardContent
										sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column' }}
									>
										<Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
											<LottieIcon
												animationData={card.animationData}
												size={isLargeCard ? 50 : 35}
												isPlaying={hoveredCardIndex === index}
												initialProgress={0.2}
											/>
											<Typography
												variant='subtitle1'
												component='h3'
												fontWeight={600}
												color={card.color}
												ml={1.5}
											>
												{card.title}
											</Typography>
										</Box>

										{Array.isArray(card.content) ? (
											<Box component='ul' sx={{ m: 0, pl: 2, flex: 1 }}>
												{card.content.map((item, itemIndex) => (
													<Typography
														key={itemIndex}
														component='li'
														variant='caption'
														color={theme.palette.text.secondary}
														sx={{ mb: 0.5, lineHeight: 1.4, fontSize: '0.75rem' }}
													>
														{item}
													</Typography>
												))}
											</Box>
										) : (
											<Typography
												variant='caption'
												color={theme.palette.text.secondary}
												sx={{ lineHeight: 1.4, flex: 1, fontSize: '0.75rem' }}
											>
												{card.content}
											</Typography>
										)}
									</CardContent>
								</Card>
							</Box>
						);
					})}
				</Box>

				{/* Segunda linha - 3 cards */}
				<Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
					{cardData.slice(2, 5).map((card, index) => {
						const actualIndex = index + 2; // Ajustar índice para hover
						const isLargeCard = actualIndex === 4; // Expected Impact

						return (
							<Box
								key={actualIndex}
								sx={{
									flex: '1 1 250px',
									maxWidth: '350px',
									minWidth: '250px',
								}}
							>
								<Card
									onMouseEnter={() => setHoveredCardIndex(actualIndex)}
									onMouseLeave={() => setHoveredCardIndex(null)}
									sx={{
										height: '100%',
										borderRadius: '16px',
										boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
										transition: 'all 0.3s ease',
										border: `1px solid ${theme.palette.divider}`,
										backgroundColor:
											theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
										'&:hover': {
											boxShadow: `0 16px 48px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.4)' : 'rgba(0, 0, 0, 0.15)'}`,
											borderColor: card.color,
										},
									}}
								>
									<CardContent
										sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column' }}
									>
										<Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
											<LottieIcon
												animationData={card.animationData}
												size={isLargeCard ? 50 : 35}
												isPlaying={hoveredCardIndex === actualIndex}
												initialProgress={0.2}
											/>
											<Typography
												variant='subtitle1'
												component='h3'
												fontWeight={600}
												color={card.color}
												ml={1.5}
											>
												{card.title}
											</Typography>
										</Box>

										{Array.isArray(card.content) ? (
											<Box component='ul' sx={{ m: 0, pl: 2, flex: 1 }}>
												{card.content.map((item, itemIndex) => (
													<Typography
														key={itemIndex}
														component='li'
														variant='caption'
														color={theme.palette.text.secondary}
														sx={{ mb: 0.5, lineHeight: 1.4, fontSize: '0.75rem' }}
													>
														{item}
													</Typography>
												))}
											</Box>
										) : (
											<Typography
												variant='caption'
												color={theme.palette.text.secondary}
												sx={{ lineHeight: 1.4, flex: 1, fontSize: '0.75rem' }}
											>
												{card.content}
											</Typography>
										)}
									</CardContent>
								</Card>
							</Box>
						);
					})}
				</Box>
			</Box>
		</Box>
	);
};

export default ProjectInfo;
