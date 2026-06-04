import React, { useEffect, useState } from 'react';
import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	Box,
	Typography,
	IconButton,
	CircularProgress,
	Radio,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Layers, X, CalendarClock } from 'lucide-react';

import useMachineSets from '../../../hooks/useMachineSets';
import { AutoScheduleMode } from '../../../hooks/useAutoSchedule';

const VIOLET = '#7c3aed';

const STEP_DESCRIPTION: Record<AutoScheduleMode, string> = {
	step1: 'Match SKU',
	step2: 'Match Style-Color',
	step3: 'Match Style-Size',
	step4: 'Match Product Family',
};

interface SetPickerDialogProps {
	open: boolean;
	site: 'nfld' | 'wtby';
	/** The step the planner chose from the Auto-Schedule menu. */
	step: AutoScheduleMode | null;
	/** Current planner (kari/mark) — scopes the listing + run to their machines. */
	person?: string;
	isRunning: boolean;
	onClose: () => void;
	onConfirm: (setId: string) => void;
}

// Lets the planner scope an auto-schedule run to a single machine set. Only THEIR
// machines in that set get (re)scheduled; the other planner's machines — even in
// the same set — and every other machine stay untouched.
const SetPickerDialog: React.FC<SetPickerDialogProps> = ({
	open,
	site,
	step,
	person,
	isRunning,
	onClose,
	onConfirm,
}) => {
	const { data: sets, isLoading, isError } = useMachineSets(site, open, person);
	const [selectedSet, setSelectedSet] = useState<string | null>(null);

	// Reset selection whenever the dialog reopens.
	useEffect(() => {
		if (open) setSelectedSet(null);
	}, [open]);

	// The Z0 set is dummy machines (Z001/Z002), never schedulable — hide it.
	const selectableSets = (sets ?? []).filter((s) => s.set_id !== 'Z0');

	const stepNumber = step ? step.replace('step', '') : '';
	const stepDescription = step ? STEP_DESCRIPTION[step] : '';

	const handleConfirm = () => {
		if (selectedSet) onConfirm(selectedSet);
	};

	return (
		<Dialog
			open={open}
			onClose={isRunning ? undefined : onClose}
			maxWidth='sm'
			fullWidth
			PaperProps={{ sx: { borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.12)' } }}
		>
			<DialogTitle
				sx={{
					display: 'flex',
					justifyContent: 'space-between',
					alignItems: 'center',
					padding: '20px 24px 14px',
					borderBottom: '1px solid #e5e7eb',
				}}
			>
				<Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
					<CalendarClock size={20} color={VIOLET} />
					<Box>
						<Typography variant='h6' fontWeight={700} color='text.primary' sx={{ lineHeight: 1.2 }}>
							Auto-Schedule · Step {stepNumber}
						</Typography>
						<Typography variant='caption' color='text.secondary'>
							{stepDescription} — choose which machine set to schedule
						</Typography>
					</Box>
				</Box>
				<IconButton onClick={onClose} size='small' disabled={isRunning} sx={{ cursor: 'pointer' }}>
					<X size={20} />
				</IconButton>
			</DialogTitle>

			<DialogContent sx={{ padding: '20px 24px' }}>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
					Only <strong>your</strong> machines in the selected set will be rescheduled. The other planner's
					machines — even in the same set — and every other machine stay exactly as they are.
				</Typography>

				{isLoading && (
					<Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
						<CircularProgress size={28} sx={{ color: VIOLET }} />
					</Box>
				)}

				{isError && (
					<Typography color='error' variant='body2' sx={{ py: 2 }}>
						Failed to load machine sets. Please close and try again.
					</Typography>
				)}

				{!isLoading && !isError && (
					<Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
						{selectableSets.map((s) => {
							const active = selectedSet === s.set_id;
							return (
								<Box
									key={s.set_id}
									onClick={() => !isRunning && setSelectedSet(s.set_id)}
									sx={{
										display: 'flex',
										alignItems: 'center',
										gap: 1.5,
										px: 2,
										py: 1.25,
										borderRadius: 2,
										border: '1px solid',
										borderColor: active ? VIOLET : 'divider',
										bgcolor: active ? alpha(VIOLET, 0.06) : 'transparent',
										cursor: isRunning ? 'not-allowed' : 'pointer',
										transition: 'all 0.15s',
										'&:hover': { borderColor: VIOLET, bgcolor: alpha(VIOLET, 0.04) },
									}}
								>
									<Radio checked={active} size='small' sx={{ p: 0, color: VIOLET, '&.Mui-checked': { color: VIOLET } }} />
									<Layers size={16} color={VIOLET} />
									<Typography fontWeight={600} fontSize='0.9rem'>
										Set {s.set_id}
									</Typography>
									<Typography variant='caption' color='text.secondary' sx={{ ml: 'auto' }}>
										{s.machine_count} {person ? 'of your ' : ''}machine{s.machine_count === 1 ? '' : 's'}
									</Typography>
								</Box>
							);
						})}
						{selectableSets.length === 0 && (
							<Typography variant='body2' color='text.secondary' sx={{ py: 2 }}>
								No machine sets found for this site.
							</Typography>
						)}
					</Box>
				)}
			</DialogContent>

			<DialogActions sx={{ padding: '14px 24px 20px', gap: 1.5, borderTop: '1px solid #e5e7eb' }}>
				<Button
					variant='outlined'
					onClick={onClose}
					disabled={isRunning}
					sx={{ textTransform: 'none', fontWeight: 500, borderColor: '#d1d5db', color: 'text.primary' }}
				>
					Cancel
				</Button>
				<Button
					variant='contained'
					onClick={handleConfirm}
					disabled={!selectedSet || isRunning}
					startIcon={isRunning ? <CircularProgress size={16} sx={{ color: 'inherit' }} /> : <CalendarClock size={16} />}
					sx={{ textTransform: 'none', fontWeight: 600, bgcolor: VIOLET, '&:hover': { bgcolor: '#6d28d9' } }}
				>
					{isRunning ? 'Scheduling...' : `Run Step ${stepNumber}${selectedSet ? ` on Set ${selectedSet}` : ''}`}
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default React.memo(SetPickerDialog);
