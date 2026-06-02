import React, { useEffect, useState } from 'react';
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	ToggleButton,
	ToggleButtonGroup,
	TextField,
	Box,
	Typography,
	Alert,
	Chip,
} from '@mui/material';
import { Palmtree } from 'lucide-react';

import useVacation, { VacationPerson, todayISO } from '../../../hooks/useVacation';
import { useToast } from '../../../store/ToastContext';

const COVER_LABEL: Record<VacationPerson, VacationPerson> = { kari: 'mark', mark: 'kari' };
const NAME: Record<VacationPerson, string> = { kari: 'Kari', mark: 'Mark' };

interface VacationDialogProps {
	open: boolean;
	onClose: () => void;
}

/**
 * Discreet "Vacation Mode" dialog (F2). Either planner can declare a vacation
 * for Kari or Mark. While today is inside the range, the other planner covers
 * all machines (both factories) and the vacationing planner is read-only.
 */
const VacationDialog: React.FC<VacationDialogProps> = ({ open, onClose }) => {
	const { records, setVacation, clearVacation } = useVacation();
	const { showToast } = useToast();

	const [person, setPerson] = useState<VacationPerson>('kari');
	const [startDate, setStartDate] = useState('');
	const [endDate, setEndDate] = useState('');

	// Prefill from the selected person's existing record when the dialog opens
	// or the person toggle changes.
	useEffect(() => {
		if (!open) return;
		const existing = records.find((r) => r.person === person);
		setStartDate(existing?.start_date ?? '');
		setEndDate(existing?.end_date ?? '');
	}, [open, person, records]);

	const existingForPerson = records.find((r) => r.person === person);
	const today = todayISO();

	const validRange = Boolean(startDate) && Boolean(endDate) && endDate >= startDate;

	const handleSave = async () => {
		if (!validRange) {
			showToast('Pick a start and end date (end on or after start).', 'warning');
			return;
		}
		try {
			await setVacation.mutateAsync({ person, start_date: startDate, end_date: endDate });
			showToast(
				`${NAME[person]} is on vacation ${startDate} → ${endDate}. ${NAME[COVER_LABEL[person]]} covers all machines during it.`,
				'success',
			);
			onClose();
		} catch (e) {
			const msg = e instanceof Error ? e.message : 'Unknown error';
			showToast(`Could not save vacation: ${msg}`, 'error');
		}
	};

	const handleClear = async () => {
		try {
			await clearVacation.mutateAsync(person);
			showToast(`${NAME[person]}'s vacation cleared.`, 'success');
			setStartDate('');
			setEndDate('');
		} catch (e) {
			const msg = e instanceof Error ? e.message : 'Unknown error';
			showToast(`Could not clear vacation: ${msg}`, 'error');
		}
	};

	const busy = setVacation.isPending || clearVacation.isPending;

	return (
		<Dialog open={open} onClose={onClose} maxWidth='xs' fullWidth>
			<DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
				<Palmtree size={18} />
				Vacation Mode
			</DialogTitle>
			<DialogContent>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
					While a planner is away, the other planner gets edit access to <strong>all</strong> machines
					(both factories), and the vacationing planner is view-only.
				</Typography>

				<Box sx={{ mb: 2 }}>
					<Typography variant='caption' color='text.secondary'>
						Who is on vacation?
					</Typography>
					<ToggleButtonGroup
						value={person}
						exclusive
						fullWidth
						size='small'
						onChange={(_, v) => v && setPerson(v as VacationPerson)}
						sx={{ mt: 0.5 }}
					>
						<ToggleButton value='kari'>Kari</ToggleButton>
						<ToggleButton value='mark'>Mark</ToggleButton>
					</ToggleButtonGroup>
				</Box>

				<Box sx={{ display: 'flex', gap: 1.5, mb: 1 }}>
					<TextField
						label='Start'
						type='date'
						size='small'
						fullWidth
						value={startDate}
						onChange={(e) => setStartDate(e.target.value)}
						InputLabelProps={{ shrink: true }}
						inputProps={{ min: today }}
					/>
					<TextField
						label='End'
						type='date'
						size='small'
						fullWidth
						value={endDate}
						onChange={(e) => setEndDate(e.target.value)}
						InputLabelProps={{ shrink: true }}
						inputProps={{ min: startDate || today }}
					/>
				</Box>

				{existingForPerson && (
					<Alert severity='info' sx={{ mt: 1.5 }}>
						<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
							<span>
								{NAME[person]} currently set: {existingForPerson.start_date} → {existingForPerson.end_date}
							</span>
							<Chip
								label={`${NAME[COVER_LABEL[person]]} covers`}
								size='small'
								color='primary'
								variant='outlined'
							/>
						</Box>
					</Alert>
				)}
			</DialogContent>
			<DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
				<Button color='error' onClick={handleClear} disabled={busy || !existingForPerson}>
					Clear {NAME[person]}'s vacation
				</Button>
				<Box sx={{ display: 'flex', gap: 1 }}>
					<Button onClick={onClose} disabled={busy}>
						Cancel
					</Button>
					<Button variant='contained' onClick={handleSave} disabled={busy || !validRange}>
						Save
					</Button>
				</Box>
			</DialogActions>
		</Dialog>
	);
};

export default VacationDialog;
