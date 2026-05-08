import React, { useMemo } from 'react';
import { Box, Typography, Card, CardContent, useTheme } from '@mui/material';
import Plot from 'react-plotly.js';
import useOrders from '../../../hooks/useOrders';
import useCapacity from '../../../hooks/useCapacity';

interface BasicStatsProps {
	scenarioId?: string;
}

const BasicStats: React.FC<BasicStatsProps> = ({ scenarioId }) => {
	const theme = useTheme();

	// Buscar dados das APIs
	const { data: ordersData, isLoading: ordersLoading } = useOrders({ scenarioId });
	const { data: capacityData, isLoading: capacityLoading } = useCapacity({ scenarioId });

	// Processar dados para as métricas
	const metrics = useMemo(() => {
		if (!ordersData?.data || !capacityData?.data) {
			return {
				totalSkus: 0,
				totalQuantity: 0,
				totalPriorityOrders: 0,
				totalWaterburyOrders: 0,
				averageWorkdayCapacity: 0,
				machineConfigData: [],
			};
		}

		const orders = ordersData.data.rows || [];
		const capacity = capacityData.data.rows || [];

		// Extrair colunas dos dados - os dados vêm em formato de cells array
		// Orders: ["M3_Skus", "Total_QTY", "Machine_Config", "Priority_Skus", "WTBY_Skus", "production_order_id"]
		const m3Skus = orders.map((row: any) => row.cells[0]); // M3_Skus
		const totalQty = orders.map((row: any) => row.cells[1]); // Total_QTY
		const machineConfig = orders.map((row: any) => row.cells[2]); // Machine_Config
		const prioritySkus = orders.map((row: any) => row.cells[3]); // Priority_Skus
		const wtbySkus = orders.map((row: any) => row.cells[4]); // WTBY_Skus

		// Calcular métricas
		const uniqueSkus = new Set(m3Skus.filter(Boolean));
		const totalSkus = uniqueSkus.size;

		const totalQuantity = totalQty.reduce((sum: number, qty: any) => {
			const numQty = typeof qty === 'number' ? qty : parseFloat(qty) || 0;
			return sum + numQty;
		}, 0);

		const totalPriorityOrders = totalQty.reduce((sum: number, qty: any, index: number) => {
			const isPriority =
				prioritySkus[index] !== 'nan' && prioritySkus[index] !== null && prioritySkus[index] !== undefined;
			const numQty = typeof qty === 'number' ? qty : parseFloat(qty) || 0;
			return isPriority ? sum + numQty : sum;
		}, 0);

		const totalWaterburyOrders = totalQty.reduce((sum: number, qty: any, index: number) => {
			const isWaterbury = wtbySkus[index] !== 'nan' && wtbySkus[index] !== null && wtbySkus[index] !== undefined;
			const numQty = typeof qty === 'number' ? qty : parseFloat(qty) || 0;
			return isWaterbury ? sum + numQty : sum;
		}, 0);

		// Calcular capacidade média - os dados vêm em formato de cells array
		// Capacity: ["tool_id", "Configuration_Number", "Machine_Configuration", "Machine_Capacity_Per_Day"]
		const toolId = capacity.map((row: any) => row.cells[0]); // tool_id
		const machineCapacity = capacity.map((row: any) => row.cells[3]); // Machine_Capacity_Per_Day

		const averageWorkdayCapacity = machineCapacity.reduce((sum: number, cap: any, index: number) => {
			const isNormal = toolId[index]?.toString().includes('normal') || false;
			const numCap = typeof cap === 'number' ? cap : parseFloat(cap) || 0;
			return isNormal ? sum + numCap : sum;
		}, 0);

		// Agrupar por Machine Config para o gráfico
		const configGroups: { [key: string]: number } = {};
		totalQty.forEach((qty: any, index: number) => {
			const config = machineConfig[index];
			const numQty = typeof qty === 'number' ? qty : parseFloat(qty) || 0;
			if (config) {
				configGroups[config] = (configGroups[config] || 0) + numQty;
			}
		});

		// Converter para array e calcular percentuais
		const machineConfigData = Object.entries(configGroups)
			.map(([name, value]) => ({
				name,
				value,
				percentage: (value / totalQuantity) * 100,
			}))
			.sort((a, b) => b.value - a.value);

		// Calcular distribuição por SKU
		const skuGroups: { [key: string]: number } = {};
		totalQty.forEach((qty: any, index: number) => {
			const sku = m3Skus[index];
			const numQty = typeof qty === 'number' ? qty : parseFloat(qty) || 0;
			if (sku) {
				skuGroups[sku] = (skuGroups[sku] || 0) + numQty;
			}
		});

		// Converter para array e ordenar por quantidade (decrescente)
		const skuDistributionData = Object.entries(skuGroups)
			.map(([sku, quantity]) => ({
				sku,
				quantity,
			}))
			.sort((a, b) => b.quantity - a.quantity);

		// Calcular média por SKU
		const averagePerSku = totalQuantity / totalSkus;

		return {
			totalSkus,
			totalQuantity,
			totalPriorityOrders,
			totalWaterburyOrders,
			averageWorkdayCapacity,
			machineConfigData,
			skuDistributionData,
			averagePerSku,
		};
	}, [ordersData, capacityData]);

	// Configuração do gráfico de rosca
	const plotData = useMemo(() => {
		if (metrics.machineConfigData.length === 0) {
			return {
				data: [],
				layout: {},
			};
		}

		const colors = [
			'#4FC3F7', // Azul turquesa
			'#FFD54F', // Amarelo claro
			'#FFB74D', // Laranja pêssego
			'#BA68C8', // Roxo claro
			'#81C784', // Verde claro
			'#64B5F6', // Azul claro
			'#F06292', // Rosa claro
		];

		return {
			data: [
				{
					values: metrics.machineConfigData.map((item) => item.value),
					labels: metrics.machineConfigData.map((item) => item.name),
					text: metrics.machineConfigData.map((item) => `${item.name}<br>${item.percentage.toFixed(1)}%`),
					textfont: {
						size: 9,
					},
					textinfo: 'text' as const,
					textposition: 'outside' as const,
					hovertemplate:
						'<b>%{label}</b><br>Quantidade: %{value:,.0f}<br>Percentual: %{percent}<extra></extra>',
					type: 'pie' as const,
					hole: 0.7,
					marker: {
						colors: colors.slice(0, metrics.machineConfigData.length),
						line: {
							color: theme.palette.mode === 'dark' ? '#333' : '#fff',
							width: 2,
						},
					},
					sort: false,
				},
			],
			layout: {
				title: {
					text: 'Order Quantity by Machine Config',
					font: {
						color: theme.palette.text.primary,
						size: 14,
					},
				},
				showlegend: false,
				margin: { t: 30, b: 10, l: 10, r: 10 },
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
			},
		};
	}, [metrics.machineConfigData, theme]);

	// Configuração do gráfico de barras com scroll horizontal
	const barChartData = useMemo(() => {
		if (!metrics.skuDistributionData || metrics.skuDistributionData.length === 0) {
			return {
				data: [],
				layout: {},
			};
		}

		// Usar todos os SKUs para scroll horizontal
		const allSkus = metrics.skuDistributionData;

		return {
			data: [
				{
					x: allSkus.map((item) => item.sku),
					y: allSkus.map((item) => item.quantity),
					type: 'bar' as const,
					marker: {
						color: 'rgba(0, 51, 102, 0.85)',
						line: {
							color: 'rgba(0, 51, 102, 0.85)',
							width: 1,
						},
					},
					hovertemplate: 'SKU: %{x}<br>Total QTY: %{y:,.0f}<br>Posição: %{pointIndex + 1}<extra></extra>',
					name: 'trace 0',
				},
				{
					x: [allSkus[0]?.sku || '', allSkus[allSkus.length - 1]?.sku || ''],
					y: [metrics.averagePerSku || 0, metrics.averagePerSku || 0],
					type: 'scatter' as const,
					mode: 'lines' as const,
					line: {
						color: 'rgba(0, 51, 102, 0.5)',
						dash: 'dash' as const,
						width: 2,
					},
					showlegend: false,
					hovertemplate: 'Avg: %{y:,.0f}<extra></extra>',
					name: 'Average',
				},
			],
			layout: {
				title: {
					text: `Distribution of Total Quantity by SKU (${allSkus.length} SKUs)`,
					font: {
						color: theme.palette.text.primary,
						size: 16,
					},
				},
				xaxis: {
					title: { text: 'SKU' },
					tickangle: -45,
					showgrid: false,
					tickfont: {
						size: 8,
					},
					// Configurações para scroll horizontal
					fixedrange: false,
					autorange: true,
					// Mostrar apenas alguns ticks para melhor performance
					nticks: Math.min(20, allSkus.length),
					// Permitir zoom e pan
					rangeslider: { visible: false },
				},
				yaxis: {
					title: { text: 'Total Quantity' },
					range: [0, 11000],
					showgrid: true,
					gridcolor: theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
					tickformat: 's',
				},
				margin: { t: 60, b: 120, l: 40, r: 10 },
				paper_bgcolor: theme.palette.mode === 'dark' ? 'transparent' : '#f8f9fa',
				plot_bgcolor: theme.palette.mode === 'dark' ? 'transparent' : '#f8f9fa',
				font: {
					color: theme.palette.text.primary,
				},
				annotations: [
					{
						x: allSkus[Math.floor(allSkus.length * 0.8)]?.sku || allSkus[0]?.sku || '',
						y: metrics.averagePerSku || 0,
						text: `Avg: ${Math.round(metrics.averagePerSku || 0)}`,
						showarrow: false,
						bgcolor: theme.palette.mode === 'dark' ? theme.palette.background.paper : 'white',
						bordercolor: theme.palette.mode === 'dark' ? theme.palette.divider : 'rgba(0, 51, 102, 0.3)',
						borderwidth: 1,
						font: {
							color: theme.palette.text.primary,
							size: 12,
						},
					},
				],
				legend: {
					x: 1,
					y: 1,
					bgcolor: 'transparent',
					bordercolor: 'transparent',
				},
			},
			config: {
				displayModeBar: true,
				displaylogo: false,
				scrollZoom: true,
				responsive: true,
			},
		};
	}, [metrics.skuDistributionData, metrics.averagePerSku, theme]);

	// Função para formatar números com vírgulas
	const formatNumber = (num: number) => {
		return num.toLocaleString('en-US');
	};

	if (ordersLoading || capacityLoading) {
		return (
			<Box sx={{ width: '100%', textAlign: 'center', py: 4 }}>
				<Typography variant='h6' color={theme.palette.text.secondary}>
					Carregando dados...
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
				Basic Stats
			</Typography>

			{/* Cards de Métricas - Layout horizontal */}
			<Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 4 }}>
				<Card
					sx={{
						borderRadius: '12px',
						boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						flex: '1 1 200px',
						minWidth: '200px',
					}}
				>
					<CardContent sx={{ p: 2 }}>
						<Typography variant='body2' color={theme.palette.text.secondary} gutterBottom>
							Total SKUs
						</Typography>
						<Typography variant='h5' fontWeight={700} color={theme.palette.text.primary}>
							{formatNumber(metrics.totalSkus)}
						</Typography>
					</CardContent>
				</Card>

				<Card
					sx={{
						borderRadius: '12px',
						boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						flex: '1 1 200px',
						minWidth: '200px',
					}}
				>
					<CardContent sx={{ p: 2 }}>
						<Typography variant='body2' color={theme.palette.text.secondary} gutterBottom>
							Total Quantity
						</Typography>
						<Typography variant='h5' fontWeight={700} color={theme.palette.text.primary}>
							{formatNumber(metrics.totalQuantity)}
						</Typography>
					</CardContent>
				</Card>

				<Card
					sx={{
						borderRadius: '12px',
						boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						flex: '1 1 200px',
						minWidth: '200px',
					}}
				>
					<CardContent sx={{ p: 2 }}>
						<Typography variant='body2' color={theme.palette.text.secondary} gutterBottom>
							Total Priority Orders
						</Typography>
						<Typography variant='h5' fontWeight={700} color={theme.palette.text.primary}>
							{formatNumber(metrics.totalPriorityOrders)}
						</Typography>
					</CardContent>
				</Card>

				<Card
					sx={{
						borderRadius: '12px',
						boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						flex: '1 1 200px',
						minWidth: '200px',
					}}
				>
					<CardContent sx={{ p: 2 }}>
						<Typography variant='body2' color={theme.palette.text.secondary} gutterBottom>
							Total Waterbury Orders
						</Typography>
						<Typography variant='h5' fontWeight={700} color={theme.palette.text.primary}>
							{formatNumber(metrics.totalWaterburyOrders)}
						</Typography>
					</CardContent>
				</Card>

				<Card
					sx={{
						borderRadius: '12px',
						boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						flex: '1 1 200px',
						minWidth: '200px',
					}}
				>
					<CardContent sx={{ p: 2 }}>
						<Typography variant='body2' color={theme.palette.text.secondary} gutterBottom>
							Average Workday Capacity
						</Typography>
						<Typography variant='h5' fontWeight={700} color={theme.palette.text.primary}>
							{formatNumber(metrics.averageWorkdayCapacity)}
						</Typography>
					</CardContent>
				</Card>
			</Box>

			{/* Gráficos - Layout vertical */}
			<Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
				{/* Gráfico de Rosca - Largura total */}
				<Box sx={{ width: '100%' }}>
					<Card
						sx={{
							borderRadius: '12px',
							boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
							border: `1px solid ${theme.palette.divider}`,
							backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
							height: '100%',
						}}
					>
						<CardContent sx={{ p: 3, width: '100%' }}>
							{metrics.machineConfigData.length > 0 ? (
								<Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
									<Plot
										data={plotData.data}
										layout={plotData.layout}
										config={plotData.config}
										style={{ width: '100%', height: '360px', maxWidth: '360px' }}
									/>
								</Box>
							) : (
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										height: '360px',
										flexDirection: 'column',
										gap: 2,
									}}
								>
									<Typography variant='h6' color={theme.palette.text.secondary}>
										Order Quantity by Machine Config
									</Typography>
									<Typography variant='body2' color={theme.palette.text.secondary}>
										Nenhum dado disponível
									</Typography>
								</Box>
							)}
						</CardContent>
					</Card>
				</Box>

				{/* Gráfico de Barras - Largura total com scroll personalizado */}
				<Box sx={{ width: '100%' }}>
					<Card
						sx={{
							borderRadius: '12px',
							boxShadow: `0 4px 20px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
							border: `1px solid ${theme.palette.divider}`,
							backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
							height: '100%',
						}}
					>
						<CardContent sx={{ p: 3, width: '100%' }}>
							{metrics.skuDistributionData && metrics.skuDistributionData.length > 0 ? (
								<>
									{/* Container com scroll horizontal nativo */}
									<Box
										sx={{
											width: '100%',
											overflowX: 'auto',
											'&::-webkit-scrollbar': {
												height: '8px',
											},
											'&::-webkit-scrollbar-track': {
												backgroundColor:
													theme.palette.mode === 'dark'
														? 'rgba(255, 255, 255, 0.1)'
														: 'rgba(0, 0, 0, 0.1)',
												borderRadius: '4px',
											},
											'&::-webkit-scrollbar-thumb': {
												backgroundColor: theme.palette.primary.main,
												borderRadius: '4px',
												'&:hover': {
													backgroundColor: theme.palette.primary.dark,
												},
											},
										}}
									>
										<Plot
											data={barChartData.data}
											layout={barChartData.layout}
											config={barChartData.config}
											style={{ width: '100%', height: '500px', minWidth: '800px' }}
										/>
									</Box>

									{/* Instruções de scroll */}
									<Box sx={{ textAlign: 'center', mt: 2 }}>
										<Typography variant='caption' color={theme.palette.text.secondary}>
											💡 Use the horizontal scroll bar to navigate through all{' '}
											{metrics.skuDistributionData.length} SKUs
										</Typography>
									</Box>
								</>
							) : (
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										height: '500px',
										flexDirection: 'column',
										gap: 2,
									}}
								>
									<Typography variant='h6' color={theme.palette.text.secondary}>
										Distribution of Total Quantity by SKU
									</Typography>
									<Typography variant='body2' color={theme.palette.text.secondary}>
										Nenhum dado disponível
									</Typography>
								</Box>
							)}
						</CardContent>
					</Card>
				</Box>
			</Box>
		</Box>
	);
};

export default BasicStats;
