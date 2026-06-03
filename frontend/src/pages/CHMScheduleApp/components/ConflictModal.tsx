import React, { useEffect, useMemo, useState } from 'react';
import {
	Box,
	Button,
	Checkbox,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Divider,
	FormControlLabel,
	Stack,
	Typography,
} from '@mui/material';
import { AlertTriangle, Trash2 } from 'lucide-react';

import type { DuplicateMoDescriptor } from '../../../hooks/useFinalizeSchedule';

interface ConflictModalProps {
	open: boolean;
	duplicates: DuplicateMoDescriptor[];
	/** Close the modal without changing anything. */
	onClose: () => void;
	/**
	 * Remove the given MO ids from local scheduledMOs. If `andFinalize` is true,
	 * the parent should re-trigger Finalize after the removal lands.
	 */
	onRemoveFromMySchedule: (moIds: string[], andFinalize: boolean) => void;
	isFinalizing?: boolean;
}

/**
 * Shown when Finalize is rejected by the backend because the caller's edits include MOs
 * that another planner has already finalized to a different machine.
 *
 * Per spec §6.4 the panel offers two actions on the caller's side only:
 *   • Remove Mine (per-row checkbox)
 *   • Remove All Conflicts (select-all)
 * "Keep Mine" is not implementable because the backend cannot force-remove another
 * planner's MO from their machines — coordinate offline with the other planner if needed.
 */
const ConflictModal: React.FC<ConflictModalProps> = ({
	open,
	duplicates,
	onClose,
	onRemoveFromMySchedule,
	isFinalizing = false,
}) => {
	// Track which conflict rows the user has selected to remove. Default: all selected.
	const allIds = useMemo(() => duplicates.map((d) => d.mo), [duplicates]);
	const [selected, setSelected] = useState<Set<string>>(() => new Set(allIds));

	useEffect(() => {
		if (open) setSelected(new Set(duplicates.map((d) => d.mo)));
	}, [open, duplicates]);

	const allSelected = selected.size === duplicates.length && duplicates.length > 0;
	const noneSelected = selected.size === 0;

	const toggleOne = (mo: string) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(mo)) next.delete(mo);
			else next.add(mo);
			return next;
		});
	};

	const toggleAll = () => {
		setSelected((prev) => (prev.size === duplicates.length ? new Set() : new Set(allIds)));
	};

	const handleRemoveAndFinalize = () => {
		onRemoveFromMySchedule(Array.from(selected), true);
	};

	const handleRemoveOnly = () => {
		onRemoveFromMySchedule(Array.from(selected), false);
	};

	return (
		<Dialog open={open} onClose={isFinalizing ? undefined : onClose} maxWidth='sm' fullWidth>
			<DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700, pb: 1 }}>
				<AlertTriangle size={22} className='text-amber-600' />
				Schedule Conflict — {duplicates.length} duplicate MO{duplicates.length === 1 ? '' : 's'}
			</DialogTitle>
			<DialogContent>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
					These MOs are already scheduled by the other planner on the machines shown. Pick the
					ones to remove from <strong>your</strong> schedule, then re-finalize. Removing here only
					affects your edits — the other planner's machines are untouched.
				</Typography>

				<Box
					sx={{
						bgcolor: 'grey.50',
						border: 1,
						borderColor: 'grey.200',
						borderRadius: 1,
						p: 1,
						maxHeight: 320,
						overflowY: 'auto',
					}}
				>
					{duplicates.length === 0 ? (
						<Typography variant='body2' color='text.secondary' fontStyle='italic' sx={{ p: 1.5 }}>
							(No details returned. Close and try again.)
						</Typography>
					) : (
						<>
							<Box
								sx={{
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'space-between',
									px: 1,
									pb: 1,
									borderBottom: 1,
									borderColor: 'grey.200',
								}}
							>
								<FormControlLabel
									control={
										<Checkbox
											size='small'
											checked={allSelected}
											indeterminate={!allSelected && !noneSelected}
											onChange={toggleAll}
											disabled={isFinalizing}
										/>
									}
									label={
										<Typography variant='caption' sx={{ fontWeight: 600 }}>
											Select all
										</Typography>
									}
								/>
								<Typography variant='caption' color='text.secondary'>
									{selected.size} of {duplicates.length} selected
								</Typography>
							</Box>
							<Stack divider={<Divider />}>
								{duplicates.map((d) => (
									<Box
										key={`${d.mo}-${d.scheduled_on}`}
										sx={{
											display: 'flex',
											alignItems: 'center',
											gap: 1,
											px: 1,
											py: 1,
										}}
									>
										<Checkbox
											size='small'
											checked={selected.has(d.mo)}
											onChange={() => toggleOne(d.mo)}
											disabled={isFinalizing}
										/>
										<Box sx={{ flex: 1, fontFamily: 'monospace', fontSize: '0.875rem' }}>
											<strong>MO {d.mo}</strong>
											<Typography
												component='span'
												variant='caption'
												sx={{ ml: 1.5, color: 'text.secondary' }}
											>
												on the other planner's machine{' '}
												<Box
													component='span'
													sx={{ fontWeight: 700, color: 'primary.main', fontFamily: 'monospace' }}
												>
													{d.scheduled_on}
												</Box>
											</Typography>
										</Box>
									</Box>
								))}
							</Stack>
						</>
					)}
				</Box>

				<Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 2 }}>
					Need to keep one on your side instead?{' '}
					<Box component='span' sx={{ fontWeight: 600 }}>
						Coordinate with the other planner first
					</Box>{' '}
					— they need to remove it from theirs.
				</Typography>
			</DialogContent>
			<DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
				<Button onClick={onClose} disabled={isFinalizing}>
					Cancel
				</Button>
				<Button
					onClick={handleRemoveOnly}
					disabled={noneSelected || isFinalizing}
					variant='outlined'
					color='primary'
				>
					Remove from my schedule
				</Button>
				<Button
					onClick={handleRemoveAndFinalize}
					disabled={noneSelected || isFinalizing}
					variant='contained'
					color='primary'
					startIcon={isFinalizing ? <CircularProgress size={14} color='inherit' /> : <Trash2 size={14} />}
				>
					{isFinalizing ? 'Finalizing…' : 'Remove and Finalize'}
				</Button>
			</DialogActions>
		</Dialog>
	);
};

export default ConflictModal;
