import React from 'react';
import {
	Box,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Stack,
	Typography,
} from '@mui/material';
import { AlertTriangle } from 'lucide-react';

import type { DuplicateMoDescriptor } from '../../../hooks/useFinalizeSchedule';

interface ConflictModalProps {
	open: boolean;
	duplicates: DuplicateMoDescriptor[];
	onClose: () => void;
}

/**
 * Shown when Finalize is rejected by the backend because the caller's edits
 * include MOs that another planner has already finalized to a different machine.
 *
 * Behaviour by design (plan §5.10): we list the conflicting MOs and the machine
 * each is now on, then ask the user to manually remove those MOs from their
 * edits. We do NOT auto-refresh, auto-remove, or modify any local state — the
 * user resolves it by hand to keep semantics simple and predictable.
 */
const ConflictModal: React.FC<ConflictModalProps> = ({ open, duplicates, onClose }) => {
	return (
		<Dialog open={open} onClose={onClose} maxWidth='sm' fullWidth>
			<DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700, pb: 1 }}>
				<AlertTriangle size={22} className='text-amber-600' />
				Finalize Failed — Duplicate MOs Detected
			</DialogTitle>
			<DialogContent>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
					The following MOs are already scheduled by another planner. Remove them from
					your edits, then click <strong>Finalize</strong> again.
				</Typography>
				<Box
					sx={{
						bgcolor: 'grey.50',
						border: 1,
						borderColor: 'grey.200',
						borderRadius: 1,
						p: 1.5,
						maxHeight: 280,
						overflowY: 'auto',
					}}
				>
					{duplicates.length === 0 ? (
						<Typography variant='body2' color='text.secondary' fontStyle='italic'>
							(No details returned. Refresh the page and try again.)
						</Typography>
					) : (
						<Stack spacing={1}>
							{duplicates.map((d) => (
								<Box
									key={`${d.mo}-${d.scheduled_on}`}
									sx={{
										display: 'flex',
										alignItems: 'baseline',
										justifyContent: 'space-between',
										fontFamily: 'monospace',
										fontSize: '0.875rem',
									}}
								>
									<Box>
										<strong>MO {d.mo}</strong>
										<span style={{ marginLeft: 8, color: '#666' }}>→ on machine</span>
									</Box>
									<Box sx={{ fontWeight: 700, color: 'primary.main' }}>{d.scheduled_on}</Box>
								</Box>
							))}
						</Stack>
					)}
				</Box>
				<Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
					Your local edits have not been changed. Find these MOs in your schedule (or queue),
					remove them, then finalize again.
				</Typography>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} variant='contained' color='primary' autoFocus>
					OK
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default ConflictModal;
