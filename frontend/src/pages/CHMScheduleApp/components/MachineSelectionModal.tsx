import React, { useState } from 'react';
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	Box,
	Typography,
	Autocomplete,
	TextField,
} from '@mui/material';
import { Machine } from '../types';

interface MachineSelectionModalProps {
	open: boolean;
	machines: Machine[];
	selectedMOsCount: number;
	onClose: () => void;
	onConfirm: (machineId: string) => void;
}

const MachineSelectionModal: React.FC<MachineSelectionModalProps> = ({
	open,
	machines,
	selectedMOsCount,
	onClose,
	onConfirm,
}) => {
	const [selectedMachineId, setSelectedMachineId] = useState<string>('');

	const handleConfirm = () => {
		if (selectedMachineId) {
			onConfirm(selectedMachineId);
			setSelectedMachineId('');
		}
	};

	const handleClose = () => {
		setSelectedMachineId('');
		onClose();
	};

	return (
		<Dialog open={open} onClose={handleClose} maxWidth='sm' fullWidth>
			<DialogTitle>
				Move {selectedMOsCount} MO{selectedMOsCount !== 1 ? 's' : ''} to Machine
			</DialogTitle>
			<DialogContent>
				<Box sx={{ mt: 2 }}>
					<Autocomplete
						options={machines}
						value={machines.find((machine) => machine.id === selectedMachineId) ?? null}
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
								<Typography variant='body1' sx={{ fontWeight: 600 }}>
									{machine.id}
								</Typography>
								<Typography variant='caption' color='text.secondary'>
									{machine.facility} - {machine.config}
								</Typography>
								</Box>
							</li>
						)}
						renderInput={(params) => (
							<TextField
								{...params}
								label='Select Machine'
								placeholder='Type machine id...'
								sx={{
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
					<Typography variant='body2' color='text.secondary' sx={{ mt: 2 }}>
						The selected MO{selectedMOsCount !== 1 ? 's will' : ' will'} be added to the end of the selected
						machine's schedule.
					</Typography>
				</Box>
			</DialogContent>
			<DialogActions>
				<Button onClick={handleClose}>Cancel</Button>
				<Button onClick={handleConfirm} variant='contained' disabled={!selectedMachineId}>
					Move MO{selectedMOsCount !== 1 ? 's' : ''}
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default React.memo(MachineSelectionModal);
