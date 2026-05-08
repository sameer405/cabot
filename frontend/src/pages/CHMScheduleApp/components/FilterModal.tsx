import React, { useState, useEffect, useMemo } from 'react';
import { Box, Typography, IconButton, Button, Popover, Slider, TextField, Autocomplete } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { X, RotateCcw } from 'lucide-react';
import { QueueFilter, Machine } from '../types';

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

interface FilterModalProps {
	open: boolean;
	anchorEl: HTMLElement | null;
	onClose: () => void;
	onApply: (search: string, filter: QueueFilter, selectedMachines: string[]) => void;
	queueSearch: string;
	queueFilter: QueueFilter;
	selectedMachines: string[];
	filterOptions: FilterOptions;
	machines: Machine[];
	title?: string;
	showRemainingCapacityFilter?: boolean;
}

const FilterModal: React.FC<FilterModalProps> = ({
	open,
	anchorEl,
	onClose,
	onApply,
	queueFilter,
	selectedMachines,
	filterOptions,
	machines,
	title = 'Filter Options',
	showRemainingCapacityFilter = false,
}) => {
	const theme = useTheme();
	const [tempFilter, setTempFilter] = useState<QueueFilter>(queueFilter);
	const [tempSelectedMachines, setTempSelectedMachines] = useState<string[]>(selectedMachines);

	useEffect(() => {
		if (open) {
			setTempFilter(queueFilter);
			setTempSelectedMachines(selectedMachines);
		}
	}, [open, queueFilter, selectedMachines]);

	const getFilterArray = (filterValue: string | string[]): string[] => {
		if (Array.isArray(filterValue)) return filterValue;
		if (filterValue === 'all') return [];
		return [filterValue];
	};

	const handleFilterChange = (filterKey: Exclude<keyof QueueFilter, 'remainingCapacityMin'>, value: string[]) => {
		setTempFilter({
			...tempFilter,
			[filterKey]: value.length === 0 ? 'all' : value,
		});
	};

	const handleReset = () => {
		setTempFilter({
			priority: 'all',
			set: 'all',
			machineSeries: 'all',
			machineConfig: 'all',
			style: 'all',
			color: 'all',
			size: 'all',
			remainingCapacityMin: 0,
		});
		setTempSelectedMachines([]);
	};

	const handleApply = () => {
		// Search is now handled outside the modal, so pass empty string
		onApply('', tempFilter, tempSelectedMachines);
		onClose();
	};

	const handleCancel = () => {
		// Reset to original values (search is handled outside modal)
		setTempFilter(queueFilter);
		setTempSelectedMachines(selectedMachines);
		onClose();
	};

	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			handleApply();
		}
	};

	const machineOptions = useMemo(() => machines.map((machine) => machine.id), [machines]);
	const machineLabelMap = useMemo(() => {
		const map = new Map<string, string>();
		machines.forEach((machine) => map.set(machine.id, `${machine.id} - ${machine.facility}`));
		return map;
	}, [machines]);

	const baseAutocompleteSx = {
		'& .MuiInputBase-input': {
			color: '#111827',
			WebkitTextFillColor: '#111827',
		},
		'& .MuiInputLabel-root': {
			color: '#6b7280',
		},
		'& .MuiInputLabel-root.Mui-focused': {
			color: '#4f46e5',
		},
	};

	const autocompleteSlotProps = {
		paper: {
			sx: {
				backgroundColor: '#ffffff',
				'& .MuiAutocomplete-listbox': {
					backgroundColor: '#ffffff',
				},
				'& .MuiAutocomplete-option': {
					backgroundColor: '#ffffff',
					'&[aria-selected="true"]': {
						backgroundColor: alpha(theme.palette.primary.main, 0.16),
						color: theme.palette.primary.main,
						fontWeight: 600,
					},
					'&.Mui-focused': {
						backgroundColor: alpha(theme.palette.primary.main, 0.08),
					},
					'&.Mui-focused[aria-selected="true"]': {
						backgroundColor: alpha(theme.palette.primary.main, 0.22),
					},
				},
			},
		},
	};

	return (
		<Popover
			open={open}
			anchorEl={anchorEl}
			onClose={handleCancel}
			anchorOrigin={{
				vertical: 'bottom',
				horizontal: 'left',
			}}
			transformOrigin={{
				vertical: 'top',
				horizontal: 'left',
			}}
			PaperProps={{
				onKeyDown: handleKeyDown,
				sx: {
					width: 400,
					maxWidth: '90vw',
					maxHeight: '90vh',
					display: 'flex',
					flexDirection: 'column',
					overflow: 'hidden',
					backgroundColor: 'white',
				},
			}}
		>
			{/* Header */}
			<div className='p-6 border-b border-gray-200 bg-white flex items-center justify-between'>
				<h3 className='font-bold text-lg text-gray-900'>{title}</h3>
				<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
					<Button
						variant='outlined'
						size='small'
						startIcon={<RotateCcw size={16} />}
						onClick={handleReset}
						sx={{ minWidth: 'auto', whiteSpace: 'nowrap' }}
					>
						Reset
					</Button>
					<IconButton onClick={handleCancel} size='small' sx={{ color: 'text.secondary' }}>
						<X size={20} />
					</IconButton>
				</Box>
			</div>

			{/* Content */}
			<div className='p-6 overflow-y-auto flex-1'>
				<Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
					{/* Machine Filters Section */}
					<Typography
						variant='caption'
						sx={{
							color: 'text.secondary',
							fontWeight: 600,
							textTransform: 'uppercase',
							letterSpacing: 0.5,
							fontSize: '0.7rem',
							mb: 0.5,
						}}
					>
						Machine Filters
					</Typography>

					<Autocomplete
						multiple
						size='small'
						options={filterOptions.machineSeries}
						value={getFilterArray(tempFilter.machineSeries)}
						onChange={(_event, value) => handleFilterChange('machineSeries', value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						renderInput={(params) => <TextField {...params} label='Machine Series' />}
						sx={baseAutocompleteSx}
					/>

					<Autocomplete
						multiple
						size='small'
						options={machineOptions}
						value={tempSelectedMachines}
						onChange={(_event, value) => setTempSelectedMachines(value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						getOptionLabel={(option) => machineLabelMap.get(option) || option}
						renderInput={(params) => <TextField {...params} label='Machines' />}
						sx={baseAutocompleteSx}
					/>

					<Autocomplete
						multiple
						size='small'
						options={filterOptions.sets}
						value={getFilterArray(tempFilter.set)}
						onChange={(_event, value) => handleFilterChange('set', value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						renderInput={(params) => <TextField {...params} label='Set' />}
						sx={baseAutocompleteSx}
					/>

					<Autocomplete
						multiple
						size='small'
						options={filterOptions.machineConfigs}
						value={getFilterArray(tempFilter.machineConfig)}
						onChange={(_event, value) => handleFilterChange('machineConfig', value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						renderInput={(params) => <TextField {...params} label='Machine Config' />}
						sx={baseAutocompleteSx}
					/>

					{/* SKU Filters Section */}
					<Box
						sx={{
							mt: 1,
							mb: 0.5,
							pt: 1,
							borderTop: 1,
							borderColor: 'divider',
						}}
					>
						<Typography
							variant='caption'
							sx={{
								color: 'text.secondary',
								fontWeight: 600,
								textTransform: 'uppercase',
								letterSpacing: 0.5,
								fontSize: '0.7rem',
							}}
						>
							SKU Filters
						</Typography>
					</Box>

					<Autocomplete
						multiple
						size='small'
						options={filterOptions.styles}
						value={getFilterArray(tempFilter.style)}
						onChange={(_event, value) => handleFilterChange('style', value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						renderInput={(params) => <TextField {...params} label='Style' />}
						sx={baseAutocompleteSx}
					/>

					<Box sx={{ display: 'flex', gap: 1 }}>
						<Autocomplete
							multiple
							size='small'
							options={filterOptions.colors}
							value={getFilterArray(tempFilter.color)}
							onChange={(_event, value) => handleFilterChange('color', value)}
							disableCloseOnSelect
							slotProps={autocompleteSlotProps}
							renderInput={(params) => <TextField {...params} label='Color' />}
							sx={{ ...baseAutocompleteSx, flex: 1 }}
						/>

						<Autocomplete
							multiple
							size='small'
							options={filterOptions.sizes}
							value={getFilterArray(tempFilter.size)}
							onChange={(_event, value) => handleFilterChange('size', value)}
							disableCloseOnSelect
							slotProps={autocompleteSlotProps}
							renderInput={(params) => <TextField {...params} label='Size' />}
							sx={{ ...baseAutocompleteSx, flex: 1 }}
						/>
					</Box>

					<Autocomplete
						multiple
						size='small'
						options={filterOptions.priorities}
						value={getFilterArray(tempFilter.priority)}
						onChange={(_event, value) => handleFilterChange('priority', value)}
						disableCloseOnSelect
						slotProps={autocompleteSlotProps}
						getOptionLabel={(option) =>
							option === '1' ? 'Priority' : option === '5' ? 'Non-Priority' : option
						}
						renderInput={(params) => <TextField {...params} label='Priority' />}
						sx={baseAutocompleteSx}
					/>

					{showRemainingCapacityFilter && (
						<Box>
							<Typography
								variant='caption'
								sx={{
									color: 'text.secondary',
									fontWeight: 600,
									textTransform: 'uppercase',
									letterSpacing: 0.5,
									fontSize: '0.7rem',
									display: 'block',
									mb: 1,
								}}
							>
								Remaining Machine Capacity &gt;= {tempFilter.remainingCapacityMin}%
							</Typography>
							<Slider
								value={tempFilter.remainingCapacityMin}
								onChange={(_event, value) =>
									setTempFilter({
										...tempFilter,
										remainingCapacityMin: Array.isArray(value) ? value[0] : value,
									})
								}
								min={0}
								max={100}
								step={1}
								valueLabelDisplay='auto'
								valueLabelFormat={(value) => `${value}%`}
							/>
						</Box>
					)}
				</Box>
			</div>

			{/* Footer with Cancel and Apply buttons */}
			<div className='p-4 border-t border-gray-200 flex justify-end gap-3'>
				<Button onClick={handleCancel} variant='outlined' sx={{ minWidth: 100 }}>
					Cancel
				</Button>
				<Button onClick={handleApply} variant='contained' sx={{ minWidth: 100, bgcolor: 'violet.600' }}>
					Apply
				</Button>
			</div>
		</Popover>
	);
};

export default React.memo(FilterModal);
