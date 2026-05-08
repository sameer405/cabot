import React, { useState, useEffect } from 'react';
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	TextField,
	Box,
	Typography,
	IconButton,
} from '@mui/material';
import { Calendar, Upload, Download, RefreshCw, X } from 'lucide-react';

interface AutoScheduleDialogProps {
	open: boolean;
	onClose: () => void;
	onSubmit: (formData: {
		startDate: string;
		endDate: string;
		moFile: File | null;
		constraintFile: File | null;
	}) => void;
	onFetchExisting: () => void;
}

// Helper function to get start of current month in YYYY-MM-DD format
const getStartOfCurrentMonth = (): string => {
	const now = new Date();
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, '0');
	return `${year}-${month}-01`;
};

// Helper function to get end of current month in YYYY-MM-DD format
const getEndOfCurrentMonth = (): string => {
	const now = new Date();
	const year = now.getFullYear();
	const month = now.getMonth() + 1;
	// Get the last day of the month
	const lastDay = new Date(year, month, 0).getDate();
	const monthStr = String(month).padStart(2, '0');
	return `${year}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
};

const AutoScheduleDialog: React.FC<AutoScheduleDialogProps> = ({
	open,
	onClose,
	onSubmit,
	onFetchExisting,
}) => {
	const [startDate, setStartDate] = useState<string>(getStartOfCurrentMonth());
	const [endDate, setEndDate] = useState<string>(getEndOfCurrentMonth());
	const [moFile, setMoFile] = useState<File | null>(null);
	const [constraintFile, setConstraintFile] = useState<File | null>(null);

	// Reset dates to current month when dialog opens
	useEffect(() => {
		if (open) {
			setStartDate(getStartOfCurrentMonth());
			setEndDate(getEndOfCurrentMonth());
		}
	}, [open]);

	const handleMoFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		if (event.target.files && event.target.files[0]) {
			setMoFile(event.target.files[0]);
		}
	};

	const handleConstraintFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		if (event.target.files && event.target.files[0]) {
			setConstraintFile(event.target.files[0]);
		}
	};

	const handleSubmit = () => {
		onSubmit({
			startDate,
			endDate,
			moFile,
			constraintFile,
		});
		// Reset form to current month
		setStartDate(getStartOfCurrentMonth());
		setEndDate(getEndOfCurrentMonth());
		setMoFile(null);
		setConstraintFile(null);
		onClose();
	};

	const handleClose = () => {
		// Reset form on close to current month
		setStartDate(getStartOfCurrentMonth());
		setEndDate(getEndOfCurrentMonth());
		setMoFile(null);
		setConstraintFile(null);
		onClose();
	};

	return (
		<Dialog
			open={open}
			onClose={handleClose}
			maxWidth='md'
			fullWidth
			sx={{
				zIndex: 101,
			}}
			PaperProps={{
				sx: {
					borderRadius: '12px',
					boxShadow: '0 8px 32px rgba(0, 0, 0, 0.12)',
					backgroundColor: 'white',
				},
			}}
		>
			<DialogTitle
				sx={{
					display: 'flex',
					justifyContent: 'space-between',
					alignItems: 'center',
					padding: '24px 24px 16px 24px',
					borderBottom: '1px solid #e5e7eb',
				}}
			>
				<Typography variant='h5' fontWeight={600} color='text.primary'>
					Auto Schedule Configuration
				</Typography>
				<IconButton
					onClick={handleClose}
					size='small'
					sx={{
						color: 'text.secondary',
						'&:hover': {
							backgroundColor: 'action.hover',
						},
					}}
					style={{ cursor: 'pointer' }}
				>
					<X size={20} />
				</IconButton>
			</DialogTitle>

			<DialogContent sx={{ padding: '24px', backgroundColor: 'white' }}>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 4 }}>
					Configure your scheduling parameters and upload necessary files.
				</Typography>

				{/* Schedule Period Section */}
				<Box sx={{ mb: 4 }}>
					<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
						<Calendar size={20} color='#6b7280' />
						<Typography variant='subtitle1' fontWeight={600} color='text.primary'>
							SCHEDULE PERIOD
						</Typography>
					</Box>

					<Box sx={{ display: 'flex', gap: 2 }}>
						<TextField
							fullWidth
							label='Start Date'
							type='date'
							value={startDate}
							onChange={(e) => setStartDate(e.target.value)}
							InputLabelProps={{
								shrink: true,
							}}
							inputProps={{
								sx: {
									cursor: 'pointer',
									'&::-webkit-calendar-picker-indicator': {
										cursor: 'pointer',
									},
								},
							}}
							sx={{
								'& .MuiOutlinedInput-root': {
									'&:hover fieldset': {
										borderColor: 'primary.main',
									},
								},
							}}
						/>
						<TextField
							fullWidth
							label='End Date'
							type='date'
							value={endDate}
							onChange={(e) => setEndDate(e.target.value)}
							InputLabelProps={{
								shrink: true,
							}}
							inputProps={{
								sx: {
									cursor: 'pointer',
									'&::-webkit-calendar-picker-indicator': {
										cursor: 'pointer',
									},
								},
							}}
							sx={{
								'& .MuiOutlinedInput-root': {
									'&:hover fieldset': {
										borderColor: 'primary.main',
									},
								},
							}}
						/>
					</Box>
				</Box>

				{/* Optional Uploads Section */}
				<Box>
					<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
						<Upload size={20} color='#6b7280' />
						<Typography variant='subtitle1' fontWeight={600} color='text.primary'>
							OPTIONAL UPLOADS
						</Typography>
					</Box>

					{/* MO Upload */}
					<Box sx={{ mb: 3 }}>
						<Typography variant='body2' fontWeight={500} sx={{ mb: 1, color: 'text.primary' }}>
							MO Upload
						</Typography>
						<Box
							sx={{
								width: '100%',
								display: 'flex',
								alignItems: 'center',
								border: '1px solid #d1d5db',
								borderRadius: '4px',
								backgroundColor: 'white',
								'&:hover': {
									borderColor: '#9ca3af',
								},
								'&:focus-within': {
									borderColor: '#2563eb',
									borderWidth: '2px',
								},
							}}
						>
							<Button
								variant='text'
								component='label'
								startIcon={<Upload size={16} />}
								sx={{
									color: '#2563eb',
									'&:hover': {
										backgroundColor: 'rgba(37, 99, 235, 0.08)',
									},
									textTransform: 'none',
									fontWeight: 500,
									borderRadius: '4px 0 0 4px',
									padding: '8px 16px',
								}}
								style={{ cursor: 'pointer' }}
							>
								Choose File
								<input
									type='file'
									hidden
									accept='.csv,.xlsx,.xls'
									onChange={handleMoFileChange}
								/>
							</Button>
							<Box
								sx={{
									flex: 1,
									padding: '8px 16px',
									color: moFile ? 'text.primary' : 'text.secondary',
									fontSize: '0.875rem',
									borderLeft: '1px solid #d1d5db',
									minHeight: '40px',
									display: 'flex',
									alignItems: 'center',
								}}
							>
								{moFile ? moFile.name : 'No file chosen'}
							</Box>
						</Box>
					</Box>

					{/* Constraint Upload */}
					<Box>
						<Typography variant='body2' fontWeight={500} sx={{ mb: 1, color: 'text.primary' }}>
							Constraint Upload
						</Typography>
						<Box
							sx={{
								width: '100%',
								display: 'flex',
								alignItems: 'center',
								border: '1px solid #d1d5db',
								borderRadius: '4px',
								backgroundColor: 'white',
								'&:hover': {
									borderColor: '#9ca3af',
								},
								'&:focus-within': {
									borderColor: '#2563eb',
									borderWidth: '2px',
								},
							}}
						>
							<Button
								variant='text'
								component='label'
								startIcon={<Upload size={16} />}
								sx={{
									color: '#2563eb',
									'&:hover': {
										backgroundColor: 'rgba(37, 99, 235, 0.08)',
									},
									textTransform: 'none',
									fontWeight: 500,
									borderRadius: '4px 0 0 4px',
									padding: '8px 16px',
								}}
								style={{ cursor: 'pointer' }}
							>
								Choose File
								<input
									type='file'
									hidden
									accept='.csv,.xlsx,.xls'
									onChange={handleConstraintFileChange}
								/>
							</Button>
							<Box
								sx={{
									flex: 1,
									padding: '8px 16px',
									color: constraintFile ? 'text.primary' : 'text.secondary',
									fontSize: '0.875rem',
									borderLeft: '1px solid #d1d5db',
									minHeight: '40px',
									display: 'flex',
									alignItems: 'center',
								}}
							>
								{constraintFile ? constraintFile.name : 'No file chosen'}
							</Box>
						</Box>
					</Box>
				</Box>
			</DialogContent>

			<DialogActions
				sx={{
					padding: '16px 24px 24px 24px',
					borderTop: '1px solid #e5e7eb',
					gap: 2,
					backgroundColor: 'white',
					display: 'flex',
					width: '100%',
				}}
			>
				<Button
					variant='outlined'
					startIcon={<Download size={16} />}
					onClick={onFetchExisting}
					sx={{
						borderColor: '#d1d5db',
						color: 'text.primary',
						'&:hover': {
							borderColor: '#9ca3af',
							backgroundColor: 'action.hover',
						},
						textTransform: 'none',
						fontWeight: 500,
						width: '50%',
					}}
					style={{ cursor: 'pointer' }}
				>
					Fetch Existing
				</Button>
				<Button
					variant='contained'
					startIcon={<RefreshCw size={16} />}
					onClick={handleSubmit}
					sx={{
						backgroundColor: '#2563eb',
						'&:hover': {
							backgroundColor: '#1d4ed8',
						},
						textTransform: 'none',
						fontWeight: 500,
						width: '50%',
					}}
					style={{ cursor: 'pointer' }}
				>
					Re-run Schedule
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default React.memo(AutoScheduleDialog);


