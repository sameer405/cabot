import React from 'react';
import { Dialog, DialogContent, DialogActions, Button, Box, Typography, Chip } from '@mui/material';
import { AlertTriangle } from 'lucide-react';

export interface ConfigMismatchInfo {
	/** Machine the MO(s) are being scheduled onto, e.g. "A005". */
	machineId: string;
	/** Machine's configuration, normalized to just the config part, e.g. "M07". */
	machineConfig: string;
	/** The MO config(s) being scheduled, normalized, e.g. "M03" (or "M03, M05" for a batch). */
	moConfig: string;
	/** How many MOs are being scheduled — drives "MO" vs "MOs" wording. */
	moCount: number;
}

interface ConfigMismatchDialogProps {
	open: boolean;
	info: ConfigMismatchInfo | null;
	onCancel: () => void;
	onProceed: () => void;
}

/**
 * Warning shown when a planner schedules an unscheduled-queue MO onto a machine
 * whose configuration does not match the MO's configuration (Kari's request).
 *
 * Overriding stays possible on purpose — changing a machine's config is a real,
 * costly operation, so the planner is told the fact and can still Proceed.
 * Comparison is on the config part only (e.g. "M07"); location is already split
 * by page, so it never enters the check.
 */
const ConfigMismatchDialog: React.FC<ConfigMismatchDialogProps> = ({ open, info, onCancel, onProceed }) => {
	const plural = (info?.moCount ?? 1) !== 1;

	return (
		<Dialog open={open} onClose={onCancel} maxWidth='xs' fullWidth>
			<DialogContent sx={{ pt: 3, pb: 1 }}>
				<Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 2 }}>
					<Box
						sx={{
							flexShrink: 0,
							width: 40,
							height: 40,
							borderRadius: '50%',
							bgcolor: 'warning.light',
							color: 'warning.dark',
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
						}}
					>
						<AlertTriangle size={22} />
					</Box>
					<Box>
						<Typography variant='h6' sx={{ fontWeight: 700, lineHeight: 1.3 }}>
							Configuration mismatch
						</Typography>
						<Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
							MO configuration does not match Machine configuration. Would you still like to proceed?
						</Typography>
					</Box>
				</Box>

				{info && (
					<Box
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: 1,
							flexWrap: 'wrap',
							bgcolor: 'grey.50',
							border: '1px solid',
							borderColor: 'grey.200',
							borderRadius: 1,
							px: 1.5,
							py: 1.25,
						}}
					>
						<Typography variant='caption' color='text.secondary'>
							{plural ? 'Selected MOs' : 'MO'} config
						</Typography>
						<Chip size='small' color='warning' variant='outlined' label={info.moConfig || '—'} />
						<Typography variant='caption' color='text.secondary'>
							→ Machine {info.machineId}
						</Typography>
						<Chip size='small' variant='outlined' label={info.machineConfig || '—'} />
					</Box>
				)}
			</DialogContent>
			<DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5 }}>
				<Button onClick={onCancel} sx={{ color: 'text.secondary' }}>
					Cancel
				</Button>
				<Button variant='contained' color='warning' onClick={onProceed} disableElevation>
					Proceed anyway
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default ConfigMismatchDialog;
