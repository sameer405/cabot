import React, { useState, useEffect, useMemo } from 'react';
import {
	Box,
	Typography,
	IconButton,
	Button,
	Popper,
	Paper,
	ClickAwayListener,
	Grow,
	Slider,
	TextField,
	Autocomplete,
} from '@mui/material';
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

/** Individually toggleable filter fields. See FilterModalProps.visibleFilters. */
export type FilterFieldKey =
	| 'machineSeries'
	| 'machines'
	| 'set'
	| 'machineConfig'
	| 'style'
	| 'color'
	| 'size'
	| 'priority';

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
	placement?: 'bottom-start' | 'bottom-end' | 'bottom';
	/** Multi-user "My Machines" view-scope toggle. Only rendered when both props are set. */
	myMachinesOnly?: boolean;
	onToggleMyMachinesOnly?: () => void;
	/** Subset of filter fields to render. Omit to show all (default). */
	visibleFilters?: FilterFieldKey[];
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
	placement = 'bottom-start',
	myMachinesOnly = false,
	onToggleMyMachinesOnly,
	visibleFilters,
}) => {
	const theme = useTheme();
	const [tempFilter, setTempFilter] = useState<QueueFilter>(queueFilter);
	const [tempSelectedMachines, setTempSelectedMachines] = useState<string[]>(selectedMachines);

	// Undefined = legacy behaviour, every field visible.
	const show = (key: FilterFieldKey): boolean => !visibleFilters || visibleFilters.includes(key);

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
		onApply('', tempFilter, tempSelectedMachines);
		onClose();
	};

	const handleCancel = () => {
		setTempFilter(queueFilter);
		setTempSelectedMachines(selectedMachines);
		onClose();
	};

	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			handleApply();
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			handleCancel();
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
		popper: {
			// Disable preventOverflow so the dropdown stays anchored to the input
			// instead of being pushed to the left edge when the panel is near the
			// right side of the viewport.
			modifiers: [
				{ name: 'preventOverflow', enabled: false },
				{ name: 'flip', enabled: false },
			],
		},
	};

	return (
		<Popper
			open={open}
			anchorEl={anchorEl}
			placement={placement}
			transition
			sx={{ zIndex: 1300, pointerEvents: open ? 'auto' : 'none' }}
			modifiers={[
				{ name: 'offset', options: { offset: [0, 4] } },
				// Don't reposition on scroll or resize events.
				{ name: 'eventListeners', options: { scroll: false, resize: false } },
				// Don't shift the panel to avoid viewport edges — the panel is fixed-
				// width and popperjs's forceUpdate (called on every render) combined
				// with preventOverflow causes left-shifts whenever chips are added to
				// an Autocomplete input or a scrollbar appears/disappears.
				{ name: 'preventOverflow', enabled: false },
				{ name: 'flip', enabled: false },
			]}
		>
			{({ TransitionProps }) => (
				<Grow {...TransitionProps} timeout={200}>
					<Paper
						elevation={8}
						onKeyDown={handleKeyDown}
						sx={{
							width: 400,
							maxWidth: '90vw',
							maxHeight: '90vh',
							display: 'flex',
							flexDirection: 'column',
							overflow: 'hidden',
							backgroundColor: 'white',
						}}
					>
						{/*
						 * ClickAwayListener (default mouseEvent='onClick' in MUI v7) closes the
						 * panel when clicking outside. The onClickAway guard prevents false
						 * dismissals when clicking inside an Autocomplete dropdown portal.
						 */}
						<ClickAwayListener
							onClickAway={(event) => {
								if (
									event.target instanceof Element &&
									event.target.closest('.MuiAutocomplete-popper')
								) {
									return;
								}
								handleCancel();
							}}
						>
							<div
								style={{
									display: 'flex',
									flexDirection: 'column',
									flex: 1,
									minHeight: 0,
									overflow: 'hidden',
								}}
							>
								{/* Header — actions live here (not in a footer) so an open Autocomplete
								    dropdown can never cover Apply/Cancel (Davis feedback, June 2026). */}
								<div className='px-6 pt-4 pb-3 border-b border-gray-200 bg-white'>
									<div className='flex items-center justify-between'>
										<h3 className='font-bold text-lg text-gray-900'>{title}</h3>
										<IconButton onClick={handleCancel} size='small' sx={{ color: 'text.secondary' }}>
											<X size={20} />
										</IconButton>
									</div>
									<Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
										<Button
											variant='outlined'
											size='small'
											startIcon={<RotateCcw size={16} />}
											onClick={handleReset}
											sx={{ minWidth: 'auto', whiteSpace: 'nowrap' }}
										>
											Reset
										</Button>
										<Button onClick={handleCancel} variant='outlined' size='small' sx={{ minWidth: 80 }}>
											Cancel
										</Button>
										<Button
											onClick={handleApply}
											variant='contained'
											size='small'
											sx={{ minWidth: 80, bgcolor: 'violet.600' }}
										>
											Apply
										</Button>
									</Box>
								</div>

								{/* Content */}
								<div className='px-6 py-4 overflow-y-auto flex-1'>
									<Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
										{/* Machine Filters Section */}
										{(onToggleMyMachinesOnly ||
											show('machineSeries') ||
											show('machines') ||
											show('set') ||
											show('machineConfig')) && (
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
										)}

										{/* My Machines view-scope toggle — applies INSTANTLY (unlike other filters
										    in this modal which stage until Apply). It's a global view-scope
										    control, not a row filter, so it bypasses tempFilter. */}
										{onToggleMyMachinesOnly && (
											<Box>
												<Typography
													variant='caption'
													sx={{
														display: 'block',
														color: 'text.secondary',
														fontSize: '0.7rem',
														mb: 0.5,
													}}
												>
													View scope
												</Typography>
												<Box
													sx={{
														display: 'flex',
														backgroundColor: theme.palette.grey[100],
														border: `1px solid ${theme.palette.divider}`,
														borderRadius: 1.5,
														p: '3px',
													}}
												>
													<Box
														component='button'
														type='button'
														onClick={() => !myMachinesOnly && onToggleMyMachinesOnly()}
														sx={{
															flex: 1,
															border: 'none',
															backgroundColor: myMachinesOnly
																? theme.palette.primary.main
																: 'transparent',
															color: myMachinesOnly
																? theme.palette.primary.contrastText
																: theme.palette.text.secondary,
															fontSize: '0.8rem',
															fontWeight: myMachinesOnly ? 600 : 500,
															py: 0.75,
															borderRadius: 1,
															cursor: myMachinesOnly ? 'default' : 'pointer',
															transition: 'all 0.15s ease',
															'&:hover': {
																color: myMachinesOnly
																	? theme.palette.primary.contrastText
																	: theme.palette.text.primary,
															},
														}}
														aria-pressed={myMachinesOnly}
													>
														My machines
													</Box>
													<Box
														component='button'
														type='button'
														onClick={() => myMachinesOnly && onToggleMyMachinesOnly()}
														sx={{
															flex: 1,
															border: 'none',
															backgroundColor: !myMachinesOnly
																? theme.palette.primary.main
																: 'transparent',
															color: !myMachinesOnly
																? theme.palette.primary.contrastText
																: theme.palette.text.secondary,
															fontSize: '0.8rem',
															fontWeight: !myMachinesOnly ? 600 : 500,
															py: 0.75,
															borderRadius: 1,
															cursor: !myMachinesOnly ? 'default' : 'pointer',
															transition: 'all 0.15s ease',
															'&:hover': {
																color: !myMachinesOnly
																	? theme.palette.primary.contrastText
																	: theme.palette.text.primary,
															},
														}}
														aria-pressed={!myMachinesOnly}
													>
														All machines
													</Box>
												</Box>
											</Box>
										)}

										{show('machineSeries') && (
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
										)}

										{show('machines') && (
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
										)}

										{/* Set + Machine Config sit side-by-side to keep the modal compact. */}
										{(show('set') || show('machineConfig')) && (
											<Box sx={{ display: 'flex', gap: 1.5 }}>
												{show('set') && (
													<Autocomplete
														multiple
														size='small'
														options={filterOptions.sets}
														value={getFilterArray(tempFilter.set)}
														onChange={(_event, value) => handleFilterChange('set', value)}
														disableCloseOnSelect
														slotProps={autocompleteSlotProps}
														renderInput={(params) => <TextField {...params} label='Set' />}
														sx={{ ...baseAutocompleteSx, flex: 1 }}
													/>
												)}

												{show('machineConfig') && (
													<Autocomplete
														multiple
														size='small'
														options={filterOptions.machineConfigs}
														value={getFilterArray(tempFilter.machineConfig)}
														onChange={(_event, value) => handleFilterChange('machineConfig', value)}
														disableCloseOnSelect
														slotProps={autocompleteSlotProps}
														renderInput={(params) => <TextField {...params} label='Machine Config' />}
														sx={{ ...baseAutocompleteSx, flex: 1 }}
													/>
												)}
											</Box>
										)}

										{/* SKU Filters Section */}
										{(show('style') || show('color') || show('size')) && (
											<Typography
												variant='caption'
												sx={{
													color: 'text.secondary',
													fontWeight: 600,
													textTransform: 'uppercase',
													letterSpacing: 0.5,
													fontSize: '0.7rem',
													mt: 0.5,
												}}
											>
												SKU Filters
											</Typography>
										)}

										{show('style') && (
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
										)}

										{(show('color') || show('size')) && (
											<Box sx={{ display: 'flex', gap: 1 }}>
												{show('color') && (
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
												)}

												{show('size') && (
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
												)}
											</Box>
										)}

										{show('priority') && (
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
										)}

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

							</div>
						</ClickAwayListener>
					</Paper>
				</Grow>
			)}
		</Popper>
	);
};

export default React.memo(FilterModal);
