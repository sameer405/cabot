import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
	Button,
	Box,
	Typography,
	Chip,
	IconButton,
	Tooltip,
} from '@mui/material';
import { X } from 'lucide-react';
import { ScheduledMO } from '../types';

interface MoveToUnscheduledButtonProps {
	selectedMOs: Set<string>;
	scheduledMOs: ScheduledMO[];
	onConfirm: () => void;
	disabled?: boolean;
}

const MoveToUnscheduledButton: React.FC<MoveToUnscheduledButtonProps> = ({
	selectedMOs,
	scheduledMOs,
	onConfirm,
	disabled = false,
}) => {
	const [open, setOpen] = useState(false);

	// Get selected MOs data
	const selectedMOsData = useMemo(() => {
		return scheduledMOs.filter((mo) => selectedMOs.has(mo.id));
	}, [selectedMOs, scheduledMOs]);

	const handleOpen = () => {
		if (selectedMOs.size > 0) {
			setOpen(true);
		}
	};

	const handleClose = () => {
		setOpen(false);
	};

	const handleCancel = () => {
		handleClose();
	};

	const handleConfirm = () => {
		onConfirm();
		handleClose();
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
						Move {selectedMOs.size} MO{selectedMOs.size !== 1 ? 's' : ''} to Unscheduled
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
								<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
									{selectedMOsData.map((mo) => (
										<Chip
											key={mo.id}
											label={`${mo.id} - ${mo.sku}`}
											size='small'
											sx={{
												bgcolor: 'white',
												border: '1px solid',
												borderColor: 'grey.300',
											}}
										/>
									))}
								</Box>
							</div>
						</Box>
					)}

					<Typography variant='body2' color='text.secondary'>
						The selected MO{selectedMOs.size !== 1 ? 's will' : ' will'} be moved to the unscheduled MOs list.
						This will remove {selectedMOs.size !== 1 ? 'them' : 'it'} from the current schedule.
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
			<Tooltip title='Move to Unscheduled' arrow>
				<span>
					<button
						onClick={handleOpen}
						disabled={isButtonDisabled}
						className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
							!isButtonDisabled
								? 'bg-orange-600 text-white hover:bg-orange-700 cursor-pointer'
								: 'bg-gray-300 text-gray-500 cursor-not-allowed'
						}`}
					>
						Move to Unscheduled {selectedMOs.size > 0 && `(${selectedMOs.size})`}
					</button>
				</span>
			</Tooltip>

			{typeof document !== 'undefined' && createPortal(modalContent, document.body)}
		</>
	);
};

export default React.memo(MoveToUnscheduledButton);
