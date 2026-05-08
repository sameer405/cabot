import React, { useMemo } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import Plot from 'react-plotly.js';
import useCapacity from '../../../hooks/useCapacity';

interface CapacityTreemapsProps {
	scenarioId?: string;
}

const CapacityTreemaps: React.FC<CapacityTreemapsProps> = ({ scenarioId }) => {
	const theme = useTheme();

	// Buscar dados da API
	const { data: capacityData, isLoading: capacityLoading } = useCapacity({ scenarioId });

	// Processar dados para os treemaps
	const treemapData = useMemo(() => {
		if (!capacityData?.data) {
			return {
				northfieldNormal: [],
				northfieldWeekend: [],
				waterburyNormal: [],
			};
		}

		const capacity = capacityData.data.rows || [];

		// Extrair dados das colunas
		// Capacity: ["tool_id", "Configuration_Number", "Machine_Configuration", "Machine_Capacity_Per_Day"]
		const toolId = capacity.map((row: any) => row.cells[0]); // tool_id
		const configNumber = capacity.map((row: any) => row.cells[1]); // Configuration_Number
		const machineConfig = capacity.map((row: any) => row.cells[2]); // Machine_Configuration
		const capacityValue = capacity.map((row: any) => row.cells[3]); // Machine_Capacity_Per_Day

		// Processar dados para cada treemap
		const northfieldNormal: any[] = [];
		const northfieldWeekend: any[] = [];
		const waterburyNormal: any[] = [];

		capacity.forEach((_: any, index: number) => {
			const tool = toolId[index];
			const config = configNumber[index];
			const type = machineConfig[index];
			const value =
				typeof capacityValue[index] === 'number' ? capacityValue[index] : parseFloat(capacityValue[index]) || 0;

			const dataPoint = {
				name: tool,
				value: value,
				config: config,
				type: type,
			};

			if (tool?.includes('Northfield') && tool?.includes('normal')) {
				northfieldNormal.push(dataPoint);
			} else if (tool?.includes('Northfield') && tool?.includes('weekend')) {
				northfieldWeekend.push(dataPoint);
			} else if (tool?.includes('Waterbury') && tool?.includes('normal')) {
				waterburyNormal.push(dataPoint);
			}
		});

		return {
			northfieldNormal: northfieldNormal.sort((a, b) => b.value - a.value),
			northfieldWeekend: northfieldWeekend.sort((a, b) => b.value - a.value),
			waterburyNormal: waterburyNormal.sort((a, b) => b.value - a.value),
		};
	}, [capacityData]);

	// Configuração do treemap
	const createTreemapConfig = (data: any[], title: string) => {
		if (data.length === 0) {
			return {
				data: [],
				layout: {},
			};
		}

		return {
			data: [
				{
					type: 'treemap' as const,
					labels: data.map((item) => `${item.name}<br>${item.value.toLocaleString()}`),
					values: data.map((item) => item.value),
					parents: data.map(() => ''),
					textinfo: 'label' as const,
					hovertemplate: '<b>%{label}</b><br>Capacity: %{value:,.0f}<extra></extra>',
					marker: {
						colorscale: [
							[0, '#4FC3F7'],
							[0.2, '#81C784'],
							[0.4, '#FFD54F'],
							[0.6, '#FFB74D'],
							[0.8, '#BA68C8'],
							[1, '#F06292'],
						],
						showscale: false,
						line: {
							color: theme.palette.mode === 'dark' ? '#333' : '#fff',
							width: 2,
						},
					},
				},
			],
			layout: {
				title: {
					text: title,
					font: {
						color: theme.palette.text.primary,
						size: 14,
					},
				},
				margin: { t: 50, b: 30, l: 30, r: 30 },
				paper_bgcolor: 'transparent',
				plot_bgcolor: 'transparent',
				font: {
					color: theme.palette.text.primary,
					size: 10,
				},
			},
			config: {
				displayModeBar: false,
				responsive: true,
				autosizable: true,
			},
		};
	};

	if (capacityLoading) {
		return (
			<Box sx={{ width: '100%', textAlign: 'center', py: 4 }}>
				<Typography variant='h6' color={theme.palette.text.secondary}>
					Loading capacity data...
				</Typography>
			</Box>
		);
	}

	return (
		<Box sx={{ width: '100%', mt: 4 }}>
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
				Production Capacity Analysis
			</Typography>

			{/* Container dos 3 treemaps lado a lado */}
			<Box sx={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
				{/* Northfield Normal Capacity */}
				<Box
					sx={{
						width: '30%',
						minWidth: '300px',
						height: '600px',
						display: 'flex',
						justifyContent: 'center',
						alignItems: 'center',
					}}
				>
					{treemapData.northfieldNormal.length > 0 ? (
						<Plot
							{...createTreemapConfig(treemapData.northfieldNormal, 'Northfield Normal Capacity')}
							style={{ width: '100%', height: '100%', minHeight: '500px' }}
						/>
					) : (
						<Box
							sx={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								height: '600px',
								flexDirection: 'column',
								gap: 2,
							}}
						>
							<Typography variant='h6' color={theme.palette.text.secondary}>
								Northfield Normal Capacity
							</Typography>
							<Typography variant='body2' color={theme.palette.text.secondary}>
								No data available
							</Typography>
						</Box>
					)}
				</Box>

				{/* Northfield Weekend Capacity */}
				<Box
					sx={{
						width: '30%',
						minWidth: '300px',
						height: '600px',
						display: 'flex',
						justifyContent: 'center',
						alignItems: 'center',
					}}
				>
					{treemapData.northfieldWeekend.length > 0 ? (
						<Plot
							{...createTreemapConfig(treemapData.northfieldWeekend, 'Northfield Weekend Capacity')}
							style={{ width: '100%', height: '100%', minHeight: '500px' }}
						/>
					) : (
						<Box
							sx={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								height: '600px',
								flexDirection: 'column',
								gap: 2,
							}}
						>
							<Typography variant='h6' color={theme.palette.text.secondary}>
								Northfield Weekend Capacity
							</Typography>
							<Typography variant='body2' color={theme.palette.text.secondary}>
								No data available
							</Typography>
						</Box>
					)}
				</Box>

				{/* Waterbury Normal Capacity */}
				<Box
					sx={{
						width: '30%',
						minWidth: '300px',
						height: '600px',
						display: 'flex',
						justifyContent: 'center',
						alignItems: 'center',
					}}
				>
					{treemapData.waterburyNormal.length > 0 ? (
						<Plot
							{...createTreemapConfig(treemapData.waterburyNormal, 'Waterbury Normal Capacity')}
							style={{ width: '100%', height: '100%', minHeight: '500px' }}
						/>
					) : (
						<Box
							sx={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								height: '600px',
								flexDirection: 'column',
								gap: 2,
							}}
						>
							<Typography variant='h6' color={theme.palette.text.secondary}>
								Waterbury Normal Capacity
							</Typography>
							<Typography variant='body2' color={theme.palette.text.secondary}>
								No data available
							</Typography>
						</Box>
					)}
				</Box>
			</Box>
		</Box>
	);
};

export default CapacityTreemaps;
