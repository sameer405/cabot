import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Button, Box, Typography, Chip, IconButton, Autocomplete, TextField } from '@mui/material';
import { X } from 'lucide-react';
import { Machine } from '../types';
import { ScheduledMO } from '../types';

interface AddToMachineButtonProps {
	selectedMOs: Set<string>;
	scheduledMOs: ScheduledMO[];
	machines: Machine[];
	onConfirm: (machineId: string) => void;
	disabled?: boolean;
}

const AddToMachineButton: React.FC<AddToMachineButtonProps> = ({
	selectedMOs,
	scheduledMOs,
	machines,
	onConfirm,
	disabled = false,
}) => {
	const [open, setOpen] = useState(false);
	const [selectedMachineId, setSelectedMachineId] = useState<string>('');

	// Get selected MOs data
	const selectedMOsData = useMemo(() => {
		return scheduledMOs.filter((mo) => selectedMOs.has(mo.id));
	}, [selectedMOs, scheduledMOs]);

	const selectedSkuSet = useMemo(() => {
		return new Set(selectedMOsData.map((mo) => mo.sku));
	}, [selectedMOsData]);

	const machineSelectedSkuMap = useMemo(() => {
		const map = new Map<string, Set<string>>();
		for (const mo of scheduledMOs) {
			if (!selectedSkuSet.has(mo.sku)) continue;
			if (!map.has(mo.machineId)) {
				map.set(mo.machineId, new Set<string>());
			}
			map.get(mo.machineId)!.add(mo.sku);
		}
		return map;
	}, [scheduledMOs, selectedSkuSet]);

	// Machines that currently carry at least one MO. The rest are "empty" — they
	// come from df_machine.csv (F1) and otherwise have no rows in the schedule.
	const machinesWithMO = useMemo(() => new Set(scheduledMOs.map((mo) => mo.machineId)), [scheduledMOs]);

	// Sort options by machine id (numeric-aware) so empty machines land in their
	// natural alphabetical position instead of being appended at the very end —
	// otherwise Kari can't find them in the list.
	const sortedMachines = useMemo(
		() => [...machines].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
		[machines],
	);

	const handleOpen = () => {
		if (selectedMOs.size > 0) {
			setOpen(true);
			setSelectedMachineId('');
		}
	};

	const handleClose = () => {
		setOpen(false);
		setSelectedMachineId('');
	};

	const handleCancel = () => {
		setSelectedMachineId('');
		handleClose();
	};

	const handleConfirm = () => {
		if (selectedMachineId) {
			onConfirm(selectedMachineId);
			handleClose();
		}
	};

	const isButtonDisabled = disabled || selectedMOs.size === 0;

	const modalContent = open ? (
		<div
			className='fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[200]'
			onClick={handleCancel}
		>
			<div
				className='bg-white rounded-lg shadow-xl w-[600px] max-w-[90vw] max-h-[90vh] overflow-hidden flex flex-col'
				onClick={(e) => e.stopPropagation()}
			>
				{/* Header */}
				<div className='p-6 border-b border-gray-200 bg-gradient-to-r from-violet-50 to-white flex items-center justify-between'>
					<h3 className='font-bold text-lg text-gray-900'>
						Move {selectedMOs.size} MO{selectedMOs.size !== 1 ? 's' : ''} to Machine
					</h3>
					<IconButton onClick={handleCancel} size='small' sx={{ color: 'text.secondary' }}>
						<X size={20} />
					</IconButton>
				</div>

				{/* Content */}
				<div className='p-6 overflow-y-auto flex-1'>
					{/* Selected MOs Display */}
					{selectedMOsData.length > 0 && (
						<Box sx={{ mb: 3 }}>
							<Typography variant='subtitle2' sx={{ mb: 1, fontWeight: 600, color: 'text.secondary' }}>
								Selected MOs:
							</Typography>
							<div className='bg-gray-50 p-4 rounded-lg border border-gray-200 max-h-[150px] overflow-auto'>
								<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
									{selectedMOsData.map((mo) => (
										<Box
											key={mo.id}
											sx={{
												px: 1.25,
												py: 0.75,
												border: '1px solid',
												borderColor: 'grey.300',
												borderRadius: 1,
												bgcolor: 'white',
												display: 'flex',
												alignItems: 'center',
												gap: 1,
											}}
										>
											<Typography variant='body2' sx={{ fontWeight: 600 }}>
												{mo.id} - {mo.sku}
											</Typography>
											<Chip
												size='small'
												color='primary'
												variant='outlined'
												label={`Current: ${mo.machineId}`}
												sx={{ height: 22 }}
											/>
										</Box>
									))}
								</Box>
							</div>
						</Box>
					)}

					{/* Machine Selection */}
					<Autocomplete
						options={sortedMachines}
						value={sortedMachines.find((machine) => machine.id === selectedMachineId) ?? null}
						onChange={(_event, value) => setSelectedMachineId(value?.id ?? '')}
						isOptionEqualToValue={(option, value) => option.id === value.id}
						getOptionLabel={(option) => `${option.id} - ${option.facility}`}
						slotProps={{
							paper: {
								sx: {
									backgroundColor: '#ffffff',
									'& .MuiAutocomplete-listbox': {
										backgroundColor: '#ffffff',
									},
									'& .MuiAutocomplete-option': {
										justifyContent: 'flex-start',
										alignItems: 'flex-start',
										textAlign: 'left',
									},
								},
							},
						}}
						renderOption={(props, machine) => (
							<li
								{...props}
								style={{
									...(props.style || {}),
									justifyContent: 'flex-start',
									alignItems: 'flex-start',
									textAlign: 'left',
								}}
							>
								<Box sx={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
								<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
									<Typography variant='body1' sx={{ fontWeight: 600 }}>
										{machine.id}
									</Typography>
									{!machinesWithMO.has(machine.id) && (
										<Chip
											size='small'
											variant='outlined'
											label='empty'
											sx={{ height: 18, fontSize: '0.65rem', color: 'text.secondary' }}
										/>
									)}
								</Box>
								<Typography variant='caption' color='text.secondary'>
									{machine.facility} - {machine.config}
								</Typography>
								{machineSelectedSkuMap.has(machine.id) && (
									<Typography variant='caption' sx={{ color: 'primary.main', fontWeight: 600, mt: 0.25 }}>
										Running selected SKU: {Array.from(machineSelectedSkuMap.get(machine.id) || []).join(', ')}
									</Typography>
								)}
								</Box>
							</li>
						)}
						renderInput={(params) => (
							<TextField
								{...params}
								label='Select Machine'
								placeholder='Type machine id...'
								sx={{
									mb: 2,
									'& .MuiInputBase-input': {
										color: '#111827',
										WebkitTextFillColor: '#111827',
									},
									'& .MuiInputLabel-root': {
										color: '#6b7280',
									},
									'& .MuiInputLabel-root.Mui-focused': {
										color: 'primary.main',
									},
								}}
							/>
						)}
					/>

					<Typography variant='body2' color='text.secondary'>
						The selected MO{selectedMOs.size !== 1 ? 's will' : ' will'} be added to the end of the selected
						machine's schedule.
					</Typography>
				</div>

				{/* Footer */}
				<div className='p-6 border-t border-gray-200 flex items-center justify-end gap-3 bg-gray-50'>
					<Button onClick={handleCancel} sx={{ color: 'text.secondary' }}>
						Cancel
					</Button>
					<Button
						onClick={handleConfirm}
						variant='contained'
						disabled={!selectedMachineId}
						sx={{ bgcolor: 'primary.main' }}
					>
						Move MO{selectedMOs.size !== 1 ? 's' : ''}
					</Button>
				</div>
			</div>
		</div>
	) : null;

	if (selectedMOs.size === 0) return null;

	return (
		<>
			<button
				onClick={handleOpen}
				disabled={isButtonDisabled}
				className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
					!isButtonDisabled
						? 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
						: 'bg-gray-300 text-gray-500 cursor-not-allowed'
				}`}
			>
				Add to Machine {selectedMOs.size > 0 && `(${selectedMOs.size})`}
			</button>

			{typeof document !== 'undefined' && createPortal(modalContent, document.body)}
		</>
	);
};

export default React.memo(AddToMachineButton);
