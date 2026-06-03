import * as React from 'react';
import { styled } from '@mui/material/styles';
import {
	Box,
	Typography,
	IconButton,
	Button,
	Tooltip,
	Badge,
	Checkbox,
	TextField,
	InputAdornment,
	Menu,
	MenuItem,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ArrowForwardIosSharpIcon from '@mui/icons-material/ArrowForwardIosSharp';
import MuiAccordion, { AccordionProps } from '@mui/material/Accordion';
import MuiAccordionSummary, { AccordionSummaryProps, accordionSummaryClasses } from '@mui/material/AccordionSummary';
import MuiAccordionDetails from '@mui/material/AccordionDetails';
import { ChevronRight, ChevronLeft, Filter, Search } from 'lucide-react';
import { List, RowComponentProps, useListRef } from 'react-window';
import { QueueMO, QueueFilter, Machine } from '../types';
import { getPriorityColor, getPriorityLabel, getSKUColor, getBorderColor } from '../utils';
import FilterModal from './FilterModal';
import AppendToMachineButton from './AppendToMachineButton';
import MOTooltip from './MOTooltip';

const Accordion = styled((props: AccordionProps) => <MuiAccordion disableGutters elevation={0} square {...props} />)(
	({ theme }) => ({
		border: `1px solid ${theme.palette.divider}`,
		backgroundColor: 'white',
		'&:not(:last-child)': {
			borderBottom: 0,
		},
		'&::before': {
			display: 'none',
		},
		'&.MuiAccordion-root': {
			display: 'flex',
			flexDirection: 'column',
		},
		'&.Mui-expanded': {
			borderBottom: `1px solid ${theme.palette.divider}`,
		},
	}),
);

const AccordionSummary = styled((props: AccordionSummaryProps) => (
	<MuiAccordionSummary
		expandIcon={
			<ArrowForwardIosSharpIcon
				sx={{
					fontSize: '0.9rem',
					color: 'text.primary',
					opacity: 0.7,
					'&:hover': {
						opacity: 1,
					},
				}}
			/>
		}
		{...props}
	/>
))(({ theme }) => ({
	backgroundColor: 'white',
	flexDirection: 'row',
	[`& .${accordionSummaryClasses.expandIconWrapper}.${accordionSummaryClasses.expanded}`]: {
		transform: 'rotate(90deg)',
	},
	[`& .${accordionSummaryClasses.content}`]: {
		marginRight: theme.spacing(1),
		flex: 1,
	},
	[`& .${accordionSummaryClasses.expandIconWrapper}`]: {
		color: theme.palette.text.primary,
		opacity: 0.7,
		marginLeft: 'auto',
		'&:hover': {
			opacity: 1,
		},
	},
	...theme.applyStyles('dark', {
		backgroundColor: 'rgba(255, 255, 255, .05)',
	}),
}));

const AccordionDetails = styled(MuiAccordionDetails)(({ theme }) => ({
	padding: theme.spacing(1.5),
	borderTop: '1px solid rgba(0, 0, 0, .125)',
	backgroundColor: 'white',
	'&.MuiAccordionDetails-root': {
		display: 'flex',
		flexDirection: 'column',
		flex: 1,
		minHeight: 0,
		overflow: 'hidden',
	},
}));

interface FilterOptions {
	locations: string[];
	sets: string[];
	machineSeries: string[];
	machineConfigs: string[];
	styles: string[];
	colors: string[];
	sizes: string[];
	priorities: string[];
}

interface QueuePanelProps {
	showQueue: boolean;
	filteredQueue: QueueMO[];
	queueSearch: string;
	queueFilter: QueueFilter;
	filterOptions: FilterOptions;
	machines: Machine[];
	/** Subset of `machines` the current planner can edit. Used to limit the "Add to Machine" dropdown. */
	editableMachines?: Machine[];
	selectedMachines: string[];
	shuffleMode: boolean;
	onToggleQueue: () => void;
	onSearchChange: (value: string) => void;
	onFilterChange: (filter: QueueFilter) => void;
	onDragStart: (e: React.DragEvent, mo: QueueMO) => void;
	onMachinesChange: (machineIds: string[]) => void;
	highlightedMOId?: Set<string> | string | null; // Support both Set (multiple) and string/null (single) for backward compatibility
	selectedQueueMOs: Set<string>;
	onQueueMOCheckboxToggle: (
		moId: string,
		checked: boolean,
		options?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; orderedVisibleIds?: string[] },
	) => void;
	onAppendToMachine: (machineId: string) => void;
	onAbandonSelected: () => void;
	isAbandonPending?: boolean;
	queueMOs: QueueMO[];
	onExportCsv: () => void;
	isExportingCsv?: boolean;
	/** Multi-user "Sync Queue" — pull latest server queue into local view. */
	onSyncQueue?: () => void;
	isSyncingQueue?: boolean;
	/** Only Kari/Mark see the Sync button (Other is read-only). */
	canSyncQueue?: boolean;
	/** Multi-user view scope: only meaningful for Kari/Mark. */
	myMachinesOnly?: boolean;
	onToggleMyMachinesOnly?: () => void;
	/** Whether the current planner is a scheduler (Kari/Mark) — controls visibility of the view-scope toggle. */
	isScheduler?: boolean;
}

const QueuePanel: React.FC<QueuePanelProps> = ({
	showQueue,
	filteredQueue,
	queueSearch,
	queueFilter,
	filterOptions,
	machines,
	editableMachines,
	selectedMachines,
	shuffleMode,
	onToggleQueue,
	onSearchChange,
	onFilterChange,
	onDragStart,
	onMachinesChange,
	highlightedMOId,
	selectedQueueMOs,
	onQueueMOCheckboxToggle,
	onAppendToMachine,
	onAbandonSelected,
	isAbandonPending = false,
	queueMOs,
	onExportCsv,
	isExportingCsv = false,
	onSyncQueue,
	isSyncingQueue = false,
	canSyncQueue = false,
	myMachinesOnly = false,
	onToggleMyMachinesOnly,
	isScheduler = false,
}) => {
	const theme = useTheme();
	const [unscheduledExpanded, setUnscheduledExpanded] = React.useState<boolean>(true);
	const [filterModalOpen, setFilterModalOpen] = React.useState<boolean>(false);
	const [filterAnchorEl, setFilterAnchorEl] = React.useState<HTMLElement | null>(null);
	const unscheduledContainerRef = React.useRef<HTMLDivElement>(null);
	const [scrollableHeight, setScrollableHeight] = React.useState<number>(0);
	const listRef = useListRef(null);
	const [draggingMOId, setDraggingMOId] = React.useState<string | null>(null);
	const [contextMenu, setContextMenu] = React.useState<{ x: number; y: number } | null>(null);

	// Format date function for tooltip
	const formatDate = React.useCallback((date: Date): string => {
		return date.toLocaleString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
		});
	}, []);

	// Helper function to extract MO number from ID
	const extractMoNumber = React.useCallback((moId: string): string => {
		const match = moId.match(/\d+/);
		return match ? match[0] : moId;
	}, []);

	// Helper function to format date as month-only for MO Month display
	const formatMoMonth = React.useCallback((date: Date): string => {
		return `Month: ${date.toLocaleDateString('en-US', { month: 'long' })}`;
	}, []);

	// Keep a small buffer so the final line in each card is never clipped.
	const getRowHeight = React.useCallback((_index: number) => {
		return 168;
	}, []);

	// Calculate available height for scrolling
	React.useEffect(() => {
		const updateDimensions = () => {
			if (unscheduledContainerRef.current && unscheduledExpanded) {
				const container = unscheduledContainerRef.current;
				const containerHeight = container.clientHeight;
				const summaryHeight = 48; // AccordionSummary height
				const searchSectionHeight = 64; // Search + filter toolbar under summary
				const availableHeight = containerHeight - summaryHeight - searchSectionHeight;
				setScrollableHeight(Math.max(0, availableHeight));
			} else {
				setScrollableHeight(0);
			}
		};

		// Use a small delay to ensure DOM is ready
		const timeoutId = setTimeout(updateDimensions, 0);
		window.addEventListener('resize', updateDimensions);
		const resizeObserver = new ResizeObserver(updateDimensions);

		if (unscheduledContainerRef.current) {
			resizeObserver.observe(unscheduledContainerRef.current);
		}

		return () => {
			clearTimeout(timeoutId);
			window.removeEventListener('resize', updateDimensions);
			resizeObserver.disconnect();
		};
	}, [unscheduledExpanded]);

	const handleUnscheduledAccordionChange = (_event: React.SyntheticEvent, isExpanded: boolean) => {
		setUnscheduledExpanded(isExpanded);
	};

	const handleContextMenuClose = () => {
		setContextMenu(null);
	};

	// Check if any filters are applied
	const hasActiveFilters = React.useMemo(() => {
		if (queueSearch && queueSearch.trim().length > 0) return true;
		if (selectedMachines.length > 0) return true;
		return (
			queueFilter.priority !== 'all' ||
			queueFilter.set !== 'all' ||
			queueFilter.machineSeries !== 'all' ||
			queueFilter.machineConfig !== 'all' ||
			queueFilter.style !== 'all' ||
			queueFilter.color !== 'all' ||
			queueFilter.size !== 'all'
		);
	}, [queueSearch, queueFilter, selectedMachines]);

	// Row renderer for virtualized list
	const renderRow = React.useCallback(
		({ index, style }: RowComponentProps) => {
			const mo = filteredQueue[index];
			if (!mo) {
				return <div style={style} />;
			}

			const blockColor = getSKUColor(mo.sku);
			const borderColor = getBorderColor(undefined, mo.priority);
			const isSelected = selectedQueueMOs.has(mo.id);
			const isCurrentlyDragging = draggingMOId === mo.id;

			// Extract MO number with "MO" prefix
			const rawMoNumber = mo.originalMo || extractMoNumber(mo.id);
			const moNumber = rawMoNumber.toUpperCase().startsWith('MO') ? rawMoNumber : `MO${rawMoNumber}`;

			// Format MO Month from dueDate
			const moMonth = formatMoMonth(mo.dueDate);

			// Get Legacy ID
			const legacyId = mo.legacyId || mo.originalLegacyId || mo.originalCsvRow?.legacy_id || '';

			const moContent = (
				<div
					draggable={shuffleMode && !isSelected}
					onDragStart={(e) => {
						if (!shuffleMode || isSelected) {
							e.preventDefault();
							return;
						}

						setDraggingMOId(mo.id);

						// Create custom drag image that looks like MO design but smaller
						const dragImage = document.createElement('div');
						dragImage.style.width = '120px';
						dragImage.style.height = '48px';
						dragImage.style.backgroundColor = blockColor;
						dragImage.style.borderLeft = `4px solid ${borderColor}`;
						dragImage.style.borderRadius = '4px';
						dragImage.style.padding = '4px 8px';
						dragImage.style.boxShadow = '0 4px 8px rgba(0,0,0,0.3)';
						dragImage.style.display = 'flex';
						dragImage.style.flexDirection = 'column';
						dragImage.style.justifyContent = 'center';
						dragImage.style.fontFamily = 'monospace';
						dragImage.style.position = 'absolute';
						dragImage.style.top = '-1000px';

						const idDiv = document.createElement('div');
						idDiv.style.color = 'white';
						idDiv.style.fontSize = '0.75rem';
						idDiv.style.fontWeight = '500';
						idDiv.style.width = '100%';
						idDiv.style.maxWidth = '100%';
						idDiv.style.overflow = 'hidden';
						idDiv.style.textOverflow = 'ellipsis';
						idDiv.style.whiteSpace = 'nowrap';
						idDiv.textContent = moNumber;

						const skuDiv = document.createElement('div');
						skuDiv.style.color = 'white';
						skuDiv.style.fontSize = '0.75rem';
						skuDiv.style.opacity = '0.9';
						skuDiv.style.width = '100%';
						skuDiv.style.maxWidth = '100%';
						skuDiv.style.overflow = 'hidden';
						skuDiv.style.textOverflow = 'ellipsis';
						skuDiv.style.whiteSpace = 'nowrap';
						skuDiv.textContent = mo.legacyId ? `${mo.sku} (${mo.legacyId})` : mo.sku;

						dragImage.appendChild(idDiv);
						dragImage.appendChild(skuDiv);
						document.body.appendChild(dragImage);

						e.dataTransfer.setDragImage(dragImage, 60, 24);

						// Remove drag image after a short delay
						setTimeout(() => {
							document.body.removeChild(dragImage);
						}, 0);

						onDragStart(e, mo);
						// Set opacity during drag
						if (e.currentTarget instanceof HTMLElement) {
							e.currentTarget.style.opacity = '0.5';
						}
					}}
					onDragEnd={(e) => {
						setDraggingMOId(null);
						// Reset opacity after drag
						if (e.currentTarget instanceof HTMLElement) {
							e.currentTarget.style.opacity = '1';
						}
					}}
					onClick={(e) => e.stopPropagation()}
					onContextMenu={(e) => {
						if (!shuffleMode) return;
						e.preventDefault();
						e.stopPropagation();
						if (!isSelected) {
							onQueueMOCheckboxToggle(mo.id, true, {
								orderedVisibleIds: filteredQueue.map((item) => item.id),
							});
						}
						setContextMenu({ x: e.clientX, y: e.clientY });
					}}
					className={`p-3 border rounded-lg ${
						highlightedMOId instanceof Set
							? highlightedMOId.has(mo.id)
								? ''
								: 'bg-gray-50'
							: highlightedMOId === mo.id
								? ''
								: 'bg-gray-50'
					} ${shuffleMode && !isSelected ? 'cursor-move' : 'cursor-default'}`}
					style={{
						borderLeftWidth: '4px',
						borderLeftColor: getPriorityColor(mo.priority),
						opacity: shuffleMode ? 1 : 0.6,
						backgroundColor: isSelected ? 'rgba(34, 197, 94, 0.1)' : undefined,
						borderColor: isSelected ? 'rgba(34, 197, 94, 0.5)' : undefined,
						animation:
							highlightedMOId instanceof Set
								? highlightedMOId.has(mo.id)
									? 'highlightFade 3s ease-out forwards'
									: undefined
								: highlightedMOId === mo.id
									? 'highlightFade 3s ease-out forwards'
									: undefined,
					}}
				>
					<div className='flex items-start gap-2 mb-0'>
						{shuffleMode && (
							<Checkbox
								checked={isSelected}
								onChange={(e) => {
									e.stopPropagation();
									const nativeMouseEvent = e.nativeEvent as MouseEvent;
									onQueueMOCheckboxToggle(mo.id, e.target.checked, {
										shiftKey: nativeMouseEvent.shiftKey,
										ctrlKey: nativeMouseEvent.ctrlKey,
										metaKey: nativeMouseEvent.metaKey,
										orderedVisibleIds: filteredQueue.map((item) => item.id),
									});
								}}
								size='small'
								sx={{
									p: 0,
									'& .MuiSvgIcon-root': {
										fontSize: 20,
									},
								}}
							/>
						)}
						<div className='flex-1 min-w-0'>
							<div className='flex justify-between mb-0 gap-2'>
								<div
									className='font-mono text-sm font-bold truncate flex-1 min-w-0'
									style={{
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
									}}
									title={moNumber}
								>
									{moNumber}
								</div>
								<span
									className='text-xs px-2 py-1 rounded-full flex-shrink-0'
									style={{
										backgroundColor: getPriorityColor(mo.priority) + '20',
										color: getPriorityColor(mo.priority),
									}}
								>
									{getPriorityLabel(mo.priority)}
								</span>
							</div>
							<div className='flex flex-col gap-1'>
								{/* QTY */}
								<div
									className='text-sm text-gray-600 truncate'
									style={{
										width: '100%',
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
									}}
									title={`QTY: ${mo.quantity}`}
								>
									QTY: {mo.quantity}
								</div>
								{/* Legacy ID - Always render to maintain spacing */}
								<div
									className='text-sm text-gray-600 truncate'
									style={{
										width: '100%',
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
										minHeight: '1em', // Maintain height even when empty
									}}
									title={legacyId || ''}
								>
									{legacyId || ''}
								</div>
								{/* Item Number (SKU) — appends program number when present */}
								<div
									className='text-sm text-gray-600 truncate'
									style={{
										width: '100%',
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
									}}
									title={mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
								>
									{mo.originalProgram ? `${mo.sku}-${mo.originalProgram}` : mo.sku}
								</div>
								{/* MO Month */}
								<div
									className='text-sm text-gray-600 truncate'
									style={{
										width: '100%',
										overflow: 'hidden',
										textOverflow: 'ellipsis',
										whiteSpace: 'nowrap',
									}}
									title={moMonth}
								>
									{moMonth}
								</div>
							</div>
						</div>
					</div>
				</div>
			);

			return (
				<div
					style={{
						...style,
						paddingLeft: '8px',
						paddingRight: '8px',
						paddingTop: index === 0 ? '8px' : '6px',
						paddingBottom: index === filteredQueue.length - 1 ? '8px' : '6px',
					}}
				>
					{shuffleMode ? (
						moContent
					) : (
						<MOTooltip mo={mo} isCurrentlyDragging={isCurrentlyDragging} formatDate={formatDate}>
							{moContent}
						</MOTooltip>
					)}
				</div>
			);
		},
		[
			filteredQueue,
			selectedQueueMOs,
			shuffleMode,
			extractMoNumber,
			formatMoMonth,
			highlightedMOId,
			onDragStart,
			onQueueMOCheckboxToggle,
			draggingMOId,
			formatDate,
		],
	);

	if (showQueue) {
		return (
			<>
				<Box
					sx={{
						width: 320,
						bgcolor: 'white',
						borderRight: 1,
						borderColor: 'divider',
						display: 'flex',
						flexDirection: 'column',
						transition: 'width 0.3s ease',
						position: 'relative',
						height: '100%',
						overflow: 'visible',
						zIndex: 100,
					}}
				>
					<Box
						sx={{
							position: 'absolute',
							top: '50%',
							right: -16,
							transform: 'translateY(-50%)',
							zIndex: 1000,
							pointerEvents: 'auto',
						}}
					>
						<IconButton
							onClick={onToggleQueue}
							size='small'
							sx={{
								backgroundColor: 'white',
								color: 'text.secondary',
								boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
								border: '1px solid',
								borderColor: 'divider',
								width: 32,
								height: 32,
								'&:hover': {
									backgroundColor: 'grey.100',
									color: 'text.primary',
									boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)',
								},
							}}
						>
							<ChevronLeft size={18} />
						</IconButton>
					</Box>

					<Box
						ref={unscheduledContainerRef}
						sx={{
							position: 'relative',
							flex: 1,
							display: 'flex',
							flexDirection: 'column',
							minHeight: 0,
							overflow: 'hidden',
							zIndex: 1,
							borderBottom: !unscheduledExpanded ? `1px solid ${theme.palette.divider}` : 'none',
						}}
					>
						<Accordion
							expanded={unscheduledExpanded}
							onChange={handleUnscheduledAccordionChange}
							sx={{
								width: '100%',
								display: 'flex',
								flexDirection: 'column',
								flex: 1,
								minHeight: 0,
								overflow: 'hidden',
								'&.Mui-expanded': {
									flex: 1,
									minHeight: 0,
								},
							}}
						>
							<AccordionSummary
								component='div'
								aria-controls='unscheduled-mos-content'
								id='unscheduled-mos-header'
								sx={{
									minHeight: 48,
									flexShrink: 0,
									borderBottom: !unscheduledExpanded ? `1px solid ${theme.palette.divider}` : 'none',
									'&.Mui-expanded': {
										minHeight: 48,
										borderBottom: 'none',
									},
								}}
							>
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'space-between',
										width: '100%',
										pr: 1,
										gap: 1,
									}}
								>
									<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0 }}>
										{!(selectedQueueMOs.size > 0 && shuffleMode) && (
											<Typography
												component='span'
												variant='body2'
												sx={{ fontWeight: 600, fontSize: '0.875rem', color: 'text.secondary' }}
											>
												Unscheduled MOs ({filteredQueue.length})
											</Typography>
										)}
										{selectedQueueMOs.size > 0 && shuffleMode && (
											<Box
												sx={{
													display: 'flex',
													alignItems: 'center',
												}}
												onClick={(e) => e.stopPropagation()}
											>
												<AppendToMachineButton
													selectedMOs={selectedQueueMOs}
													queueMOs={queueMOs}
													machines={editableMachines ?? machines}
													onConfirm={onAppendToMachine}
													disabled={!shuffleMode}
												/>
											</Box>
										)}
									</Box>
									{canSyncQueue && onSyncQueue && (
										<Tooltip title='Pull latest queue from other planners' arrow>
											<span>
												<Button
													variant='outlined'
													size='small'
													onClick={(e) => {
														e.stopPropagation();
														onSyncQueue();
													}}
													disabled={isSyncingQueue}
													sx={{
														textTransform: 'none',
														minWidth: 'auto',
														px: 1.5,
														py: 0.5,
														fontSize: '0.75rem',
														minHeight: 32,
														borderColor: 'rgb(245 158 11)',
														color: 'rgb(180 83 9)',
														'&:hover': {
															borderColor: 'rgb(217 119 6)',
															backgroundColor: 'rgba(245, 158, 11, 0.08)',
														},
													}}
												>
													{isSyncingQueue ? 'Syncing...' : '↻ Sync'}
												</Button>
											</span>
										</Tooltip>
									)}
									<Tooltip title='Export unscheduled MOs CSV' arrow>
										<span>
											<Button
												variant='outlined'
												size='small'
												onClick={(e) => {
													e.stopPropagation();
													onExportCsv();
												}}
												disabled={isExportingCsv || queueMOs.length === 0}
												sx={{
													textTransform: 'none',
													minWidth: 'auto',
													px: 1.5,
													py: 0.5,
													fontSize: '0.75rem',
													minHeight: 32,
												}}
											>
												{isExportingCsv ? 'Exporting...' : 'Export'}
											</Button>
										</span>
									</Tooltip>
								</Box>
							</AccordionSummary>
							{/* Search box below Unscheduled MOs header */}
							<Box
								sx={{
									px: 2,
									pb: 1.5,
									borderBottom: `1px solid ${theme.palette.divider}`,
									flexShrink: 0,
								}}
							>
								<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
									<TextField
										fullWidth
										placeholder='Search...'
										value={queueSearch}
										onChange={(e) => onSearchChange(e.target.value)}
										size='small'
										slotProps={{
											input: {
												startAdornment: (
													<InputAdornment position='start'>
														<Search size={18} style={{ color: '#9e9e9e' }} />
													</InputAdornment>
												),
											},
										}}
										sx={{
											'& .MuiOutlinedInput-root': {
												backgroundColor: 'white',
												height: 40,
											},
										}}
									/>
									<Tooltip title='Filter unscheduled MOs' arrow>
										<span>
											<Badge
												badgeContent=''
												color='error'
												invisible={!hasActiveFilters}
												sx={{
													'& .MuiBadge-badge': {
														right: 4,
														top: 4,
														width: 8,
														height: 8,
														minWidth: 8,
													},
												}}
											>
												<Button
													variant='outlined'
													size='small'
													onClick={(e) => {
														setFilterAnchorEl(e.currentTarget);
														setFilterModalOpen(true);
													}}
													startIcon={<Filter size={16} />}
													sx={{
														color: hasActiveFilters ? 'violet.600' : 'text.secondary',
														borderColor: hasActiveFilters ? 'violet.600' : 'divider',
														backgroundColor: hasActiveFilters ? 'violet.50' : 'transparent',
														textTransform: 'none',
														whiteSpace: 'nowrap',
														minWidth: 90,
														height: 40,
														fontWeight: hasActiveFilters ? 600 : 400,
														'&:hover': {
															backgroundColor: hasActiveFilters
																? 'violet.100'
																: 'action.hover',
														},
													}}
												>
													Filter
												</Button>
											</Badge>
										</span>
									</Tooltip>
								</Box>
							</Box>
							<AccordionDetails
								sx={{
									p: 0,
									flex: 1,
									minHeight: 0,
									display: 'flex',
									flexDirection: 'column',
									overflow: 'hidden',
								}}
							>
								<Box
									sx={{
										p: 0,
										height: scrollableHeight > 0 ? `${scrollableHeight}px` : 'auto',
										maxHeight: scrollableHeight > 0 ? `${scrollableHeight}px` : 'none',
										overflow: 'hidden',
										position: 'relative',
									}}
								>
									{filteredQueue.length === 0 ? (
										<Box
											sx={{
												display: 'flex',
												flexDirection: 'column',
												alignItems: 'center',
												justifyContent: 'center',
												py: 2,
												px: 2,
												textAlign: 'center',
												height: '100%',
											}}
										>
											<Typography variant='body2' sx={{ color: 'text.secondary', mb: 1 }}>
												{queueMOs.length === 0 ? 'No unscheduled MOs' : 'No matching results'}
											</Typography>
											<Typography variant='caption' sx={{ color: 'text.disabled' }}>
												{queueMOs.length === 0
													? 'All manufacturing orders have been scheduled'
													: 'Try adjusting your filters or search criteria'}
											</Typography>
										</Box>
									) : scrollableHeight > 0 ? (
										<List
											listRef={listRef}
											rowCount={filteredQueue.length}
											rowHeight={getRowHeight}
											overscanCount={5}
											rowComponent={renderRow}
											rowProps={{}}
											style={{
												height: scrollableHeight,
												width: '100%',
											}}
										/>
									) : null}
								</Box>
							</AccordionDetails>
						</Accordion>
					</Box>
				</Box>
				{/* Right-click context menu for queue MO cards */}
				<Menu
					open={Boolean(contextMenu)}
					onClose={handleContextMenuClose}
					anchorReference='anchorPosition'
					anchorPosition={contextMenu ? { top: contextMenu.y, left: contextMenu.x } : undefined}
					sx={{ '& .MuiPaper-root': { backgroundColor: '#fff' } }}
				>
					<MenuItem
						onClick={() => {
							handleContextMenuClose();
							onAbandonSelected();
						}}
						disabled={isAbandonPending}
						sx={{ color: 'error.main' }}
					>
						Abandon{' '}
						{selectedQueueMOs.size > 1
							? `${selectedQueueMOs.size} MOs`
							: 'MO'}
					</MenuItem>
				</Menu>
				<FilterModal
					open={filterModalOpen}
					anchorEl={filterAnchorEl}
					onClose={() => {
						setFilterModalOpen(false);
					}}
					onApply={(search: string, filter: QueueFilter, machines: string[]) => {
						onSearchChange(search);
						onFilterChange(filter);
						onMachinesChange(machines);
						setFilterModalOpen(false);
					}}
					queueSearch={queueSearch}
					queueFilter={queueFilter}
					selectedMachines={selectedMachines}
					filterOptions={filterOptions}
					machines={machines}
					title='Filter Unscheduled MOs'
					myMachinesOnly={isScheduler ? myMachinesOnly : undefined}
					onToggleMyMachinesOnly={isScheduler ? onToggleMyMachinesOnly : undefined}
				/>
			</>
		);
	}

	return (
		<Box
			sx={{
				width: 48,
				bgcolor: 'white',
				borderRight: 1,
				borderColor: 'divider',
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				justifyContent: 'center',
				py: 2,
				transition: 'width 0.3s ease',
				cursor: 'pointer',
				'&:hover': {
					bgcolor: 'grey.100',
				},
			}}
			onClick={onToggleQueue}
			title='Expand Unscheduled MOs'
		>
			<IconButton
				size='small'
				sx={{
					color: 'text.secondary',
					'&:hover': {
						backgroundColor: 'transparent',
						color: 'text.primary',
					},
				}}
			>
				<ChevronRight size={20} />
			</IconButton>
		</Box>
	);
};

export default React.memo(QueuePanel);
