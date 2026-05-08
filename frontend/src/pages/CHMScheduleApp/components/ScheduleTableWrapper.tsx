import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Box, Dialog, DialogTitle, IconButton, Typography, useTheme } from '@mui/material';
import { X } from 'lucide-react';
import ScheduleTable from './ScheduleTable';
import TableHeader from './TableHeader';
import TableChips from './TableChips';
import ResizeHandle from './ResizeHandle';
import { ScheduledMO } from '../types';

interface ScheduleTableWrapperProps {
	allSchedules: ScheduledMO[];
	draggedItem: { machineId: string; index: number } | null;
	getSKUColor: (sku: string) => string;
	visibleMachinesCount: number;
	totalMachinesCount: number;
	scheduledMOsCount: number;
	visibleMOsCount: number;
	onFilterClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
	hasActiveFilters?: boolean;
}

const ScheduleTableWrapper: React.FC<ScheduleTableWrapperProps> = ({
	allSchedules,
	draggedItem,
	getSKUColor,
	visibleMachinesCount,
	totalMachinesCount,
	scheduledMOsCount,
	visibleMOsCount,
	onFilterClick,
	hasActiveFilters = false,
}) => {
	const theme = useTheme();
	const [showTable, setShowTable] = useState<boolean>(false);
	const [tableHeight, setTableHeight] = useState<number>(293); // Default height: Header (~53px) + 5 rows (5 * 48px = 240px) = 293px
	const [isResizing, setIsResizing] = useState<boolean>(false);
	const [isExpanded, setIsExpanded] = useState<boolean>(false);
	const resizeStartYRef = useRef<number>(0);
	const resizeStartHeightRef = useRef<number>(293);

	// Handle table resize - memoized to prevent re-renders
	const handleResizeStart = useCallback((e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		setIsResizing(true);
		resizeStartYRef.current = e.clientY;
		resizeStartHeightRef.current = tableHeight;
	}, [tableHeight]);

	// Handle mouse move during resize
	useEffect(() => {
		if (!isResizing) return;

		const handleMouseMove = (e: MouseEvent) => {
			const deltaY = e.clientY - resizeStartYRef.current;
			const newHeight = resizeStartHeightRef.current + deltaY;
			// Set min and max height constraints
			const minHeight = 100; // Minimum height
			const maxHeight = window.innerHeight * 0.8; // Maximum 80% of viewport height
			setTableHeight(Math.max(minHeight, Math.min(maxHeight, newHeight)));
		};

		const handleMouseUp = () => {
			setIsResizing(false);
		};

		window.addEventListener('mousemove', handleMouseMove);
		window.addEventListener('mouseup', handleMouseUp);

		return () => {
			window.removeEventListener('mousemove', handleMouseMove);
			window.removeEventListener('mouseup', handleMouseUp);
		};
	}, [isResizing, tableHeight]);

	// Memoize toggle handler
	const handleToggle = useCallback(() => {
		setShowTable((prev) => !prev);
	}, []);

	// Handle expand to full screen
	const handleExpand = useCallback(() => {
		setIsExpanded(true);
	}, []);

	// Handle close expanded view
	const handleCloseExpanded = useCallback(() => {
		setIsExpanded(false);
	}, []);

	// Memoize container styles
	const containerStyles = useMemo(
		() => ({
			display: 'flex',
			flexDirection: 'column' as const,
			borderBottom: 1,
			borderColor: 'divider',
			backgroundColor: theme.palette.background.paper,
			flexShrink: 0,
		}),
		[theme],
	);

	// Memoize table container styles
	const tableContainerStyles = useMemo(
		() => ({
			height: `${tableHeight}px`,
			overflow: 'hidden' as const,
			display: 'flex',
			flexDirection: 'column' as const,
			position: 'relative' as const,
		}),
		[tableHeight],
	);

	return (
		<>
			<Box sx={containerStyles}>
				<TableHeader showTable={showTable} onToggle={handleToggle} onExpand={handleExpand} onFilterClick={onFilterClick} hasActiveFilters={hasActiveFilters}>
					<TableChips
						schedulesCount={allSchedules.length}
						visibleMachinesCount={visibleMachinesCount}
						totalMachinesCount={totalMachinesCount}
						scheduledMOsCount={scheduledMOsCount}
						visibleMOsCount={visibleMOsCount}
					/>
				</TableHeader>
				{showTable && (
					<Box sx={tableContainerStyles}>
						<ScheduleTable
							allSchedules={allSchedules}
							draggedItem={draggedItem}
							getSKUColor={getSKUColor}
						/>
						<ResizeHandle isResizing={isResizing} onMouseDown={handleResizeStart} />
					</Box>
				)}
			</Box>

			{/* Full Screen Modal */}
			<Dialog
				open={isExpanded}
				onClose={handleCloseExpanded}
				maxWidth={false}
				fullWidth
				sx={{
					'& .MuiDialog-container': {
						height: '100vh',
					},
					'& .MuiDialog-paper': {
						width: '100%',
						height: '100%',
						maxWidth: '100%',
						maxHeight: '100%',
						m: 0,
						borderRadius: 0,
					},
				}}
			>
				<DialogTitle
					sx={{
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						p: 2,
						borderBottom: 1,
						borderColor: 'divider',
					}}
				>
					<Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
						<Typography variant='h6' sx={{ fontWeight: 700 }}>
							Schedule Data Table
						</Typography>
						<TableChips
							schedulesCount={allSchedules.length}
							visibleMachinesCount={visibleMachinesCount}
							totalMachinesCount={totalMachinesCount}
							scheduledMOsCount={scheduledMOsCount}
							visibleMOsCount={visibleMOsCount}
						/>
					</Box>
					<IconButton
						onClick={handleCloseExpanded}
						size='small'
						sx={{
							color: theme.palette.text.primary,
							'&:hover': {
								backgroundColor: theme.palette.action.hover,
							},
						}}
					>
						<X size={20} />
					</IconButton>
				</DialogTitle>
				<Box
					sx={{
						flex: 1,
						overflow: 'hidden',
						display: 'flex',
						flexDirection: 'column',
						height: 'calc(100vh - 64px)', // Subtract header height
					}}
				>
					<ScheduleTable
						allSchedules={allSchedules}
						draggedItem={draggedItem}
						getSKUColor={getSKUColor}
					/>
				</Box>
			</Dialog>
		</>
	);
};

export default React.memo(ScheduleTableWrapper);

