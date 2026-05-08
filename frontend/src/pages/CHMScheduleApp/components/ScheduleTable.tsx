import React, { useRef, useEffect } from 'react';
import {
	Typography,
	Table,
	TableHead,
	TableRow,
	TableCell,
	TableContainer,
	Paper,
	Chip,
	Card,
	Box,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { List, RowComponentProps, useListRef } from 'react-window';
import { ScheduledMO } from '../types';
import { getEventTypeColorAndLabel, isDowntimeOrChangeover, getMachineConfigColor } from '../utils';

interface ScheduleTableProps {
	allSchedules: ScheduledMO[];
	draggedItem: { machineId: string; index: number } | null;
	getSKUColor: (sku: string) => string;
}

const ROW_HEIGHT = 48; // Approximate height of each table row (reduced padding + content)

// Column widths matching the header
const COLUMN_WIDTHS = {
	machine: '10%',
	moId: '8%',
	sku: '12%',
	style: '7%',
	color: '7%',
	size: '8%',
	quantity: '8%',
	priority: '5%',
	duration: '10%',
	startTime: '14%',
	endTime: '14%',
};

const ScheduleTable: React.FC<ScheduleTableProps> = ({ allSchedules, draggedItem, getSKUColor }) => {
	const theme = useTheme();
	const listRef = useListRef(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const [containerHeight, setContainerHeight] = React.useState(600);

	// Reset cache when data changes - not needed in v2, but keeping for compatibility
	useEffect(() => {
		// react-window v2 handles this automatically
	}, [allSchedules]);

	// Calculate container height using ResizeObserver
	useEffect(() => {
		if (!containerRef.current) return;

		const updateHeight = () => {
			if (containerRef.current) {
				const height = containerRef.current.clientHeight;
				if (height > 0) {
					setContainerHeight(height);
				}
			}
		};

		// Initial measurement with a small delay to ensure layout is complete
		const timeoutId = setTimeout(updateHeight, 0);

		// Use ResizeObserver for dynamic height updates
		const resizeObserver = new ResizeObserver(() => {
			updateHeight();
		});

		resizeObserver.observe(containerRef.current);

		// Fallback to window resize
		window.addEventListener('resize', updateHeight);

		return () => {
			clearTimeout(timeoutId);
			resizeObserver.disconnect();
			window.removeEventListener('resize', updateHeight);
		};
	}, []);

	// Calculate available height for scrollable area (total height minus header)
	const scrollableHeight = React.useMemo(() => {
		// Header is approximately 53px, so scrollable area = containerHeight - header
		// For 5 visible rows: 5 * 48 = 240px
		// If containerHeight is measured, use it; otherwise use 240px for 5 rows
		if (containerHeight > 0) {
			return containerHeight;
		}
		// Default to 240px for 5 visible rows
		return 240;
	}, [containerHeight]);

	const formatDate = (date: Date) => {
		return date.toLocaleString('en-US', {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
		});
	};

	// Render a single row
	const renderRow = ({ index, style }: RowComponentProps) => {
		const schedule = allSchedules[index];
		// Extract config from originalConfigId (e.g., "NFLD_M07" -> "M07")
		const machineConfig = schedule.originalConfigId
			? schedule.originalConfigId.includes('_')
				? schedule.originalConfigId.split('_').pop() || ''
				: schedule.originalConfigId
			: '';
		if (!schedule) {
			return <Box style={style} />;
		}

		// Find index within machine's MOs (sorted by start time)
		const machineMOs = allSchedules
			.filter((mo) => mo.machineId === schedule.machineId)
			.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
		const indexInMachine = machineMOs.findIndex((mo) => mo.id === schedule.id);

		const isDragging =
			draggedItem && draggedItem.machineId === schedule.machineId && draggedItem.index === indexInMachine;

		const skuColor = getSKUColor(schedule.sku);
		
		// Check if schedule_logic is not "step_0_existing" - add red boundary highlight
		const hasNonStep0Logic = schedule.schedule_logic && schedule.schedule_logic !== 'step_0_existing';

		return (
			<Box
				component='div'
				style={{
					...style,
					display: 'flex',
					width: '100%',
					borderBottom: `1px solid ${theme.palette.divider}`,
				}}
				sx={{
					transition: 'all 0.3s ease',
					backgroundColor: isDragging ? 'error.light' : index % 2 === 1 ? 'grey.50' : 'white',
					borderLeft: isDragging ? 4 : 0,
					borderLeftColor: isDragging ? 'error.main' : 'transparent',
					// Add red boundary for schedule_logic that is not "step_0_existing"
					outline: hasNonStep0Logic ? '2px solid #ef4444' : 'none',
					outlineOffset: hasNonStep0Logic ? '-2px' : '0',
					boxShadow: hasNonStep0Logic ? '0 0 0 2px rgba(239, 68, 68, 0.5)' : 'none',
					animation: isDragging ? 'pulse 1s ease-in-out' : 'none',
					'&:hover': {
						backgroundColor: isDragging ? 'error.light' : 'grey.100',
						boxShadow: hasNonStep0Logic ? '0 0 0 2px rgba(239, 68, 68, 0.8)' : 'none',
					},
				}}
			>
				<Box
					sx={{
						width: COLUMN_WIDTHS.machine,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						gap: 1,
						flexWrap: 'wrap',
						borderRight: `1px solid ${theme.palette.divider}`,
						backgroundColor: getMachineConfigColor(machineConfig),
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							fontWeight: 600,
							color: theme.palette.text.primary,
						}}
					>
						{schedule.machineId}
					</Typography>
					{schedule.event_type && isDowntimeOrChangeover(schedule.event_type) && (
						<Chip
							label={schedule.event_type.replace(/_/g, ' ')}
							size='small'
							sx={{
								fontWeight: 500,
								fontSize: '0.7rem',
								height: 20,
								backgroundColor: getEventTypeColorAndLabel(schedule.event_type, schedule.sku).color,
								color: '#fff',
								textTransform: 'capitalize',
								'& .MuiChip-label': {
									padding: '0 6px',
								},
							}}
						/>
					)}
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.moId,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							fontWeight: 600,
							color: theme.palette.text.primary,
						}}
					>
						{schedule.id}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.sku,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Chip
						label={schedule.sku}
						size='small'
						sx={{
							fontWeight: 600,
							backgroundColor: skuColor,
							color: '#fff',
							fontFamily: 'monospace',
							'&:hover': {
								backgroundColor: skuColor,
								filter: 'brightness(0.9)',
							},
						}}
					/>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.style,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{schedule.style}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.color,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{schedule.color}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.size,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{schedule.size}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.quantity,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{schedule.quantity}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.priority,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontWeight: 600,
							color: 'primary.main',
						}}
					>
						{schedule.priority}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.duration,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{schedule.duration.toFixed(2)}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.startTime,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
						borderRight: `1px solid ${theme.palette.divider}`,
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{formatDate(schedule.startTime)}
					</Typography>
				</Box>
				<Box
					sx={{
						width: COLUMN_WIDTHS.endTime,
						padding: 1,
						color: isDragging ? 'error.main' : 'inherit',
						fontWeight: isDragging ? 600 : 'normal',
						display: 'flex',
						alignItems: 'center',
					}}
				>
					<Typography
						variant='body2'
						sx={{
							fontFamily: 'Monaco, Menlo, Ubuntu Mono, monospace',
							color: theme.palette.text.secondary,
							fontWeight: 500,
						}}
					>
						{formatDate(schedule.endTime)}
					</Typography>
				</Box>
			</Box>
		);
	};

	return (
		<Card
			sx={{
				borderRadius: 0,
				boxShadow: 0,
				border: 0,
				overflow: 'hidden',
				display: 'flex',
				flexDirection: 'column',
				height: '100%',
				maxHeight: '100%',
			}}
		>
			<TableContainer
				component={Paper}
				sx={{
					borderRadius: 2,
					flex: 1,
					display: 'flex',
					flexDirection: 'column',
					overflow: 'hidden',
					minHeight: 0,
					maxHeight: '100%',
				}}
			>
				<Table stickyHeader sx={{ tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0 }}>
					<TableHead sx={{ backgroundColor: theme.palette.grey[50] }}>
						<TableRow>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.machine,
								}}
							>
								Machine
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.moId,
								}}
							>
								MO ID
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.sku,
								}}
							>
								SKU
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.style,
								}}
							>
								Style
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.color,
								}}
							>
								Color
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.size,
								}}
							>
								Size
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.quantity,
								}}
							>
								Quantity
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.priority,
								}}
							>
								Priority
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.duration,
								}}
							>
								Duration (hours)
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									borderRight: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.startTime,
								}}
							>
								Start Time
							</TableCell>
							<TableCell
								sx={{
									fontWeight: 600,
									color: theme.palette.text.primary,
									padding: 1,
									borderBottom: `1px solid ${theme.palette.divider}`,
									width: COLUMN_WIDTHS.endTime,
								}}
							>
								End Time
							</TableCell>
						</TableRow>
					</TableHead>
				</Table>
				<Box
					ref={containerRef}
					sx={{
						flex: 1,
						overflow: 'auto',
						position: 'relative',
						minHeight: 0,
						maxHeight: '100%',
					}}
				>
					{allSchedules.length === 0 ? (
						<Box
							sx={{
								display: 'flex',
								flexDirection: 'column',
								alignItems: 'center',
								justifyContent: 'center',
								height: '100%',
								minHeight: 200,
								padding: 4,
							}}
						>
							<Typography
								variant='h6'
								sx={{
									color: theme.palette.text.secondary,
									fontWeight: 500,
									mb: 1,
								}}
							>
								No matching results
							</Typography>
							<Typography
								variant='body2'
								sx={{
									color: theme.palette.text.disabled,
								}}
							>
								Try adjusting your filters to see more machines
							</Typography>
						</Box>
					) : (
						scrollableHeight > 0 && (
							<List
								listRef={listRef}
								rowCount={allSchedules.length}
								rowHeight={ROW_HEIGHT}
								overscanCount={5}
								rowComponent={renderRow}
								rowProps={{}}
								style={{
									height: scrollableHeight,
									width: '100%',
								}}
							/>
						)
					)}
				</Box>
			</TableContainer>
		</Card>
	);
};

export default React.memo(ScheduleTable);
