import React, { useMemo } from 'react';
import {
	Box,
	Typography,
	useTheme,
	Card,
	CardContent,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
} from '@mui/material';
import Plot from 'react-plotly.js';
import useOrders from '../../../hooks/useOrders';
import abcAnalysisConceptImage from '../../../images/OverviewPageImages/abcAnalysisConcept.png';

interface ABCAnalysisProps {
	scenarioId?: string;
}

const ABCAnalysis: React.FC<ABCAnalysisProps> = ({ scenarioId }) => {
	const theme = useTheme();

	// Buscar dados das APIs
	const { data: ordersData, isLoading: ordersLoading } = useOrders({ scenarioId });

	// Processar dados para ABC Analysis
	const abcData = useMemo(() => {
		if (!ordersData?.data) {
			return {
				processedData: [],
				plotData: [],
				layout: {},
			};
		}

		const orders = ordersData.data.rows || [];

		// Extrair colunas dos dados
		const m3Skus = orders.map((row: any) => row.cells[0]); // M3_Skus
		const totalQty = orders.map((row: any) => row.cells[1]); // Total_QTY

		// Criar array de objetos com SKU e quantidade
		const skuData = m3Skus.map((sku: any, index: number) => ({
			SKU_ID: sku,
			Order_Quantity: typeof totalQty[index] === 'number' ? totalQty[index] : parseFloat(totalQty[index]) || 0,
		}));

		// Ordenar por Order_Quantity (decrescente)
		const sortedData = skuData.sort((a, b) => b.Order_Quantity - a.Order_Quantity);

		// Calcular total de quantidade
		const totalQuantity = sortedData.reduce((sum, item) => sum + item.Order_Quantity, 0);

		// Adicionar rank, rank_pct, cum_sum, cum_sum_pct e classificação ABC
		const processedData = sortedData.map((item, index) => {
			const rank = index + 1;
			const rank_pct = (rank / sortedData.length) * 100;
			const cum_sum = sortedData.slice(0, index + 1).reduce((sum, prevItem) => sum + prevItem.Order_Quantity, 0);
			const cum_sum_pct = (cum_sum / totalQuantity) * 100;

			// Classificação ABC baseada no cum_sum_pct
			let ABC = 'C';
			if (cum_sum_pct <= 40) {
				ABC = 'A';
			} else if (cum_sum_pct <= 80) {
				ABC = 'B';
			}

			return {
				...item,
				rank,
				rank_pct,
				cum_sum,
				cum_sum_pct,
				ABC,
			};
		});

		// Preparar dados para o gráfico
		const plotData = [
			{
				x: processedData.map((item) => item.rank_pct),
				y: processedData.map((item) => item.cum_sum_pct),
				type: 'scatter' as const,
				mode: 'lines+markers' as const,
				line: {
					color: 'rgba(0, 51, 102, 0.8)',
					width: 3,
				},
				marker: {
					size: 4,
					color: processedData.map((item) => {
						switch (item.ABC) {
							case 'A':
								return '#2E7D32'; // Verde
							case 'B':
								return '#F57C00'; // Laranja
							case 'C':
								return '#D32F2F'; // Vermelho
							default:
								return '#666';
						}
					}),
				},
				hovertemplate:
					'SKU: %{text}<br>Rank: %{x:.1f}%<br>Cumulative: %{y:.1f}%<br>Class: %{customdata}<extra></extra>',
				text: processedData.map((item) => item.SKU_ID),
				customdata: processedData.map((item) => item.ABC),
			},
		];

		const layout = {
			title: {
				text: 'ABC Analysis - Pareto Chart',
				font: {
					color: theme.palette.text.primary,
					size: 16,
				},
			},
			xaxis: {
				title: { text: '% Number of Items' },
				tickformat: '.1f',
				ticksuffix: '%',
				range: [0, 100],
				showgrid: true,
				gridcolor: theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
			},
			yaxis: {
				title: { text: '% Cumulative Value' },
				tickformat: '.1f',
				ticksuffix: '%',
				range: [0, 100],
				showgrid: true,
				gridcolor: theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
			},
			margin: { t: 60, b: 60, l: 60, r: 40 },
			paper_bgcolor: 'transparent',
			plot_bgcolor: 'transparent',
			font: {
				color: theme.palette.text.primary,
				size: 12,
			},
			annotations: [
				{
					x: 20,
					y: 80,
					text: 'Class A (≤40%)',
					showarrow: false,
					bgcolor: 'rgba(46, 125, 50, 0.1)',
					bordercolor: '#2E7D32',
					borderwidth: 1,
					font: { color: '#2E7D32', size: 12 },
				},
				{
					x: 60,
					y: 40,
					text: 'Class B (40-80%)',
					showarrow: false,
					bgcolor: 'rgba(245, 124, 0, 0.1)',
					bordercolor: '#F57C00',
					borderwidth: 1,
					font: { color: '#F57C00', size: 12 },
				},
				{
					x: 80,
					y: 20,
					text: 'Class C (>80%)',
					showarrow: false,
					bgcolor: 'rgba(211, 47, 47, 0.1)',
					bordercolor: '#D32F2F',
					borderwidth: 1,
					font: { color: '#D32F2F', size: 12 },
				},
			],
		};

		return {
			processedData,
			plotData,
			layout,
		};
	}, [ordersData, theme]);

	// Calcular estatísticas
	const stats = useMemo(() => {
		if (abcData.processedData.length === 0) {
			return { totalSkus: 0, classA: 0, classB: 0, classC: 0 };
		}

		const totalSkus = abcData.processedData.length;
		const classA = abcData.processedData.filter((item) => item.ABC === 'A').length;
		const classB = abcData.processedData.filter((item) => item.ABC === 'B').length;
		const classC = abcData.processedData.filter((item) => item.ABC === 'C').length;

		return { totalSkus, classA, classB, classC };
	}, [abcData.processedData]);

	if (ordersLoading) {
		return (
			<Box sx={{ width: '100%', textAlign: 'center', py: 4 }}>
				<Typography variant='h6' color={theme.palette.text.secondary}>
					Loading ABC Analysis...
				</Typography>
			</Box>
		);
	}

	return (
		<Box sx={{ width: '100%', mt: 4 }}>
			{/* Título Principal */}
			<Typography
				variant='h4'
				component='h2'
				fontWeight={700}
				color={theme.palette.text.primary}
				mb={2}
				sx={{
					backgroundClip: 'text',
					WebkitBackgroundClip: 'text',
				}}
			>
				ABC Analysis
			</Typography>

			{/* Descrição */}
			<Typography variant='body1' color={theme.palette.text.secondary} mb={4} sx={{ maxWidth: '800px' }}>
				ABC analysis is a method of classifying items according to their relative importance. It helps identify
				which items contribute most to the total value and require different management strategies.
			</Typography>

			{/* Layout Principal - 2 Colunas */}
			<Box sx={{ display: 'flex', gap: 4, mb: 4, flexDirection: { xs: 'column', md: 'row' } }}>
				{/* Coluna Esquerda - ABC Analysis Concept */}
				<Box sx={{ flex: { xs: '1', md: '5' }, minWidth: 0 }}>
					<Card
						sx={{
							height: '100%',
							borderRadius: '16px',
							boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
							border: `1px solid ${theme.palette.divider}`,
							backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						}}
					>
						<CardContent sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column' }}>
							<Typography
								variant='h5'
								component='h3'
								fontWeight={600}
								color={theme.palette.text.primary}
								mb={3}
							>
								ABC Analysis Concept
							</Typography>

							<Box
								sx={{
									width: '100%',
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'center',
									borderRadius: '12px',
									mb: 3,
									overflow: 'hidden',
									backgroundColor:
										theme.palette.mode === 'dark'
											? 'rgba(255, 255, 255, 0.02)'
											: 'rgba(0, 0, 0, 0.01)',
									border: `1px solid ${theme.palette.divider}`,
								}}
							>
								<img
									src={abcAnalysisConceptImage}
									alt='ABC Analysis Concept - Pareto Chart showing A, B, C classification'
									style={{
										width: '100%',
										height: '100%',
										objectFit: 'contain',
										borderRadius: '8px',
									}}
								/>
							</Box>

							<Typography variant='body2' color={theme.palette.text.secondary} sx={{ flex: 1 }}>
								The ABC analysis categorizes inventory items into three groups based on their
								contribution to total value, helping prioritize management efforts and resources.
							</Typography>
						</CardContent>
					</Card>
				</Box>

				{/* Coluna Direita - ABC Analysis Results */}
				<Box sx={{ flex: { xs: '1', md: '7' }, minWidth: 0 }}>
					<Card
						sx={{
							height: '100%',
							borderRadius: '16px',
							boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
							border: `1px solid ${theme.palette.divider}`,
							backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						}}
					>
						<CardContent sx={{ p: 3, height: '100%' }}>
							<Typography
								variant='h5'
								component='h3'
								fontWeight={600}
								color={theme.palette.text.primary}
								mb={3}
							>
								ABC Analysis Results
							</Typography>

							{abcData.processedData.length > 0 ? (
								<Plot
									data={abcData.plotData}
									layout={abcData.layout}
									config={{
										displayModeBar: true,
										displaylogo: false,
										responsive: true,
										autosizable: true,
									}}
									style={{ width: '100%', height: '500px' }}
								/>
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
										ABC Analysis Results
									</Typography>
									<Typography variant='body2' color={theme.palette.text.secondary}>
										No data available
									</Typography>
								</Box>
							)}
						</CardContent>
					</Card>
				</Box>
			</Box>

			{/* Seção Explicativa - Understanding ABC Analysis */}
			<Box sx={{ mt: 4 }}>
				<Typography variant='h5' component='h3' fontWeight={600} color={theme.palette.text.primary} mb={2}>
					Understanding ABC Analysis
				</Typography>

				<Typography variant='body1' color={theme.palette.text.secondary} mb={4} sx={{ maxWidth: '800px' }}>
					ABC analysis categorizes inventory items based on their value contribution, helping prioritize
					management efforts and optimize resource allocation across different item segments.
				</Typography>

				<Card
					sx={{
						borderRadius: '16px',
						boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0.1)'}`,
						border: `1px solid ${theme.palette.divider}`,
						backgroundColor: theme.palette.mode === 'dark' ? theme.palette.background.paper : '#f8f9fa',
						overflow: 'hidden',
					}}
				>
					<CardContent sx={{ p: 0 }}>
						<TableContainer
							sx={{
								backgroundColor: 'transparent',
								boxShadow: 'none',
								border: 'none',
							}}
						>
							<Table>
								<TableHead>
									<TableRow
										sx={{
											backgroundColor:
												theme.palette.mode === 'dark'
													? theme.palette.secondary.main
													: theme.palette.primary.main,
											'&:hover': {
												backgroundColor:
													theme.palette.mode === 'dark'
														? theme.palette.secondary.main
														: theme.palette.primary.main,
											},
										}}
									>
										<TableCell
											sx={{
												fontWeight: 600,
												color:
													theme.palette.mode === 'dark'
														? theme.palette.text.primary
														: 'white',
												fontSize: '14px',
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Segment
										</TableCell>
										<TableCell
											sx={{
												fontWeight: 600,
												color:
													theme.palette.mode === 'dark'
														? theme.palette.text.primary
														: 'white',
												fontSize: '14px',
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Share of Items
										</TableCell>
										<TableCell
											sx={{
												fontWeight: 600,
												color:
													theme.palette.mode === 'dark'
														? theme.palette.text.primary
														: 'white',
												fontSize: '14px',
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Share of Volume/Value
										</TableCell>
										<TableCell
											sx={{
												fontWeight: 600,
												color:
													theme.palette.mode === 'dark'
														? theme.palette.text.primary
														: 'white',
												fontSize: '14px',
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											What it Means
										</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{/* Class A */}
									<TableRow
										sx={{
											backgroundColor:
												theme.palette.mode === 'dark'
													? 'rgba(40, 167, 69, 0.05)'
													: 'rgba(40, 167, 69, 0.02)',
											borderLeft: `4px solid ${theme.palette.success.main}`,
											'&:hover': {
												backgroundColor:
													theme.palette.mode === 'dark'
														? 'rgba(40, 167, 69, 0.1)'
														: 'rgba(40, 167, 69, 0.05)',
												transform: 'translateX(4px)',
												transition: 'all 0.3s ease',
											},
										}}
									>
										<TableCell
											sx={{
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											<Box
												sx={{
													display: 'inline-flex',
													alignItems: 'center',
													justifyContent: 'center',
													width: 32,
													height: 32,
													backgroundColor: theme.palette.success.main,
													borderRadius: '50%',
													color: 'white',
													fontWeight: 700,
													fontSize: '14px',
													boxShadow: `0 2px 8px ${theme.palette.success.main}40`,
												}}
											>
												A
											</Box>
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.success.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											~13%
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.success.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											~40%
										</TableCell>
										<TableCell
											sx={{
												border: 'none',
												py: 2,
												px: 3,
												fontSize: '12px',
												lineHeight: 1.4,
												color: theme.palette.text.primary,
											}}
										>
											Elite set drives disproportionate business
										</TableCell>
									</TableRow>

									{/* Class B */}
									<TableRow
										sx={{
											backgroundColor:
												theme.palette.mode === 'dark'
													? 'rgba(255, 193, 7, 0.05)'
													: 'rgba(255, 193, 7, 0.02)',
											borderLeft: `4px solid ${theme.palette.warning.main}`,
											'&:hover': {
												backgroundColor:
													theme.palette.mode === 'dark'
														? 'rgba(255, 193, 7, 0.1)'
														: 'rgba(255, 193, 7, 0.05)',
												transform: 'translateX(4px)',
												transition: 'all 0.3s ease',
											},
										}}
									>
										<TableCell
											sx={{
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											<Box
												sx={{
													display: 'inline-flex',
													alignItems: 'center',
													justifyContent: 'center',
													width: 32,
													height: 32,
													backgroundColor: theme.palette.warning.main,
													borderRadius: '50%',
													color: 'white',
													fontWeight: 700,
													fontSize: '14px',
													boxShadow: `0 2px 8px ${theme.palette.warning.main}40`,
												}}
											>
												B
											</Box>
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.warning.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Next ~45%
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.warning.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Cumulative ≈80%
										</TableCell>
										<TableCell
											sx={{
												border: 'none',
												py: 2,
												px: 3,
												fontSize: '12px',
												lineHeight: 1.4,
												color: theme.palette.text.primary,
											}}
										>
											Mid-tier, not mission-critical
										</TableCell>
									</TableRow>

									{/* Class C */}
									<TableRow
										sx={{
											backgroundColor:
												theme.palette.mode === 'dark'
													? 'rgba(255, 74, 74, 0.05)'
													: 'rgba(255, 74, 74, 0.02)',
											borderLeft: `4px solid ${theme.palette.error.main}`,
											'&:hover': {
												backgroundColor:
													theme.palette.mode === 'dark'
														? 'rgba(255, 74, 74, 0.1)'
														: 'rgba(255, 74, 74, 0.05)',
												transform: 'translateX(4px)',
												transition: 'all 0.3s ease',
											},
										}}
									>
										<TableCell
											sx={{
												textAlign: 'center',
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											<Box
												sx={{
													display: 'inline-flex',
													alignItems: 'center',
													justifyContent: 'center',
													width: 32,
													height: 32,
													backgroundColor: theme.palette.error.main,
													borderRadius: '50%',
													color: 'white',
													fontWeight: 700,
													fontSize: '14px',
													boxShadow: `0 2px 8px ${theme.palette.error.main}40`,
												}}
											>
												C
											</Box>
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.error.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Remaining ~42%
										</TableCell>
										<TableCell
											sx={{
												textAlign: 'center',
												fontWeight: 600,
												fontSize: '14px',
												color: theme.palette.error.main,
												border: 'none',
												py: 2,
												px: 3,
											}}
										>
											Only ~20%
										</TableCell>
										<TableCell
											sx={{
												border: 'none',
												py: 2,
												px: 3,
												fontSize: '12px',
												lineHeight: 1.4,
												color: theme.palette.text.primary,
											}}
										>
											Long-tail, limited individual value
										</TableCell>
									</TableRow>
								</TableBody>
							</Table>
						</TableContainer>

						{/* Estatísticas Atuais */}
						<Box
							sx={{
								p: 4,
								backgroundColor:
									theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.5)',
								borderTop: `1px solid ${theme.palette.divider}`,
							}}
						>
							<Typography variant='h6' fontWeight={600} color={theme.palette.text.primary} mb={3}>
								Current Analysis Results
							</Typography>
							<Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										gap: 1,
										p: 2,
										borderRadius: '12px',
										backgroundColor:
											theme.palette.mode === 'dark'
												? 'rgba(40, 167, 69, 0.15)'
												: 'rgba(40, 167, 69, 0.08)',
										border: `2px solid ${theme.palette.success.main}`,
										boxShadow: `0 4px 12px ${theme.palette.success.main}20`,
									}}
								>
									<Box
										sx={{
											width: 12,
											height: 12,
											backgroundColor: theme.palette.success.main,
											borderRadius: '50%',
										}}
									/>
									<Typography variant='body2' color={theme.palette.text.secondary} fontWeight={600}>
										Class A: {stats.classA} SKUs (
										{((stats.classA / stats.totalSkus) * 100).toFixed(1)}%)
									</Typography>
								</Box>
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										gap: 1,
										p: 2,
										borderRadius: '12px',
										backgroundColor:
											theme.palette.mode === 'dark'
												? 'rgba(255, 193, 7, 0.15)'
												: 'rgba(255, 193, 7, 0.08)',
										border: `2px solid ${theme.palette.warning.main}`,
										boxShadow: `0 4px 12px ${theme.palette.warning.main}20`,
									}}
								>
									<Box
										sx={{
											width: 12,
											height: 12,
											backgroundColor: theme.palette.warning.main,
											borderRadius: '50%',
										}}
									/>
									<Typography variant='body2' color={theme.palette.text.secondary} fontWeight={600}>
										Class B: {stats.classB} SKUs (
										{((stats.classB / stats.totalSkus) * 100).toFixed(1)}%)
									</Typography>
								</Box>
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										gap: 1,
										p: 2,
										borderRadius: '12px',
										backgroundColor:
											theme.palette.mode === 'dark'
												? 'rgba(255, 74, 74, 0.15)'
												: 'rgba(255, 74, 74, 0.08)',
										border: `2px solid ${theme.palette.error.main}`,
										boxShadow: `0 4px 12px ${theme.palette.error.main}20`,
									}}
								>
									<Box
										sx={{
											width: 12,
											height: 12,
											backgroundColor: theme.palette.error.main,
											borderRadius: '50%',
										}}
									/>
									<Typography variant='body2' color={theme.palette.text.secondary} fontWeight={600}>
										Class C: {stats.classC} SKUs (
										{((stats.classC / stats.totalSkus) * 100).toFixed(1)}%)
									</Typography>
								</Box>
							</Box>
						</Box>
					</CardContent>
				</Card>
			</Box>
		</Box>
	);
};

export default ABCAnalysis;
