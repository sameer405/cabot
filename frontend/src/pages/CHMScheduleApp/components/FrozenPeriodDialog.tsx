import React from 'react';
import { Printer, ArrowRight } from 'lucide-react';
import { ScheduledMO } from '../types';

interface PrintedRescheduleDialogProps {
	open: boolean;
	/** The printed MOs that will be affected by this reschedule. */
	mos: ScheduledMO[];
	/** Target machine id — set for bulk Move-to-machine; undefined for in-progress drag (destination not yet known). */
	targetMachineId?: string;
	onConfirm: () => void;
	onCancel: () => void;
}

const formatSlot = (machineId: string | undefined, startTime: Date | undefined): string => {
	const parts: string[] = [];
	if (machineId) parts.push(machineId);
	if (startTime) {
		parts.push(
			startTime.toLocaleString('en-US', {
				weekday: 'short',
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit',
				hour12: false,
			}),
		);
	}
	return parts.join(' · ');
};

const PrintedRescheduleDialog: React.FC<PrintedRescheduleDialogProps> = ({
	open,
	mos,
	targetMachineId,
	onConfirm,
	onCancel,
}) => {
	if (!open || mos.length === 0) return null;
	const isBulk = mos.length > 1;
	const singleMo = !isBulk ? mos[0] : null;

	return (
		<div
			className='fixed inset-0 bg-black/40 flex items-center justify-center z-[200]'
			onClick={onCancel}
		>
			<div
				className='bg-white rounded-xl shadow-2xl w-[540px] max-w-[92vw] overflow-hidden border border-slate-200'
				onClick={(e) => e.stopPropagation()}
				role='dialog'
				aria-modal='true'
				aria-labelledby='printed-reschedule-title'
			>
				<div className='px-6 pt-6 pb-4 border-b border-slate-100 bg-gradient-to-b from-amber-50 to-white'>
					<div className='flex items-start gap-3'>
						<div className='shrink-0 w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center'>
							<Printer size={18} />
						</div>
						<div>
							<h3
								id='printed-reschedule-title'
								className='font-semibold text-lg text-slate-900 leading-tight'
							>
								{isBulk
									? `${mos.length} of these MOs have already been printed`
									: 'This MO has already been printed'}
							</h3>
							<p className='text-sm text-slate-500 mt-1'>
								Printed MOs are physically on the shop floor with the artisan.
							</p>
						</div>
					</div>
				</div>

				<div className='px-6 py-5'>
					{singleMo ? (
						<div className='space-y-3'>
							<div>
								<div className='text-xs uppercase tracking-wide text-slate-500 mb-1 font-semibold'>
									Order
								</div>
								<div className='font-mono text-sm font-bold text-slate-900'>{singleMo.id}</div>
								{singleMo.sku && (
									<div className='text-xs text-slate-600 mt-0.5'>
										{singleMo.originalProgram
											? `${singleMo.sku}-${singleMo.originalProgram}`
											: singleMo.sku}
									</div>
								)}
							</div>

							{targetMachineId ? (
								<div>
									<div className='text-xs uppercase tracking-wide text-slate-500 mb-1 font-semibold'>
										Move
									</div>
									<div className='flex items-center gap-2 text-sm text-slate-800 flex-wrap'>
										<span className='font-medium'>
											{formatSlot(singleMo.machineId, singleMo.startTime)}
										</span>
										<ArrowRight size={14} className='text-slate-400' />
										<span className='font-medium'>{targetMachineId}</span>
									</div>
								</div>
							) : (
								<div>
									<div className='text-xs uppercase tracking-wide text-slate-500 mb-1 font-semibold'>
										Currently scheduled
									</div>
									<div className='text-sm text-slate-800 font-medium'>
										{formatSlot(singleMo.machineId, singleMo.startTime)}
									</div>
								</div>
							)}
						</div>
					) : (
						<div>
							<div className='text-xs uppercase tracking-wide text-slate-500 mb-2 font-semibold'>
								Printed MOs in this move
							</div>
							<ul className='max-h-44 overflow-auto rounded-md border border-slate-200 divide-y divide-slate-100'>
								{mos.map((mo) => (
									<li
										key={mo.id}
										className='px-3 py-2 flex items-center gap-2 text-sm bg-slate-50 hover:bg-slate-100'
									>
										<Printer size={12} className='text-amber-600 shrink-0' />
										<span className='font-mono font-semibold text-slate-900'>{mo.id}</span>
										<span className='text-slate-500 ml-auto text-xs'>
											{formatSlot(mo.machineId, mo.startTime)}
										</span>
									</li>
								))}
							</ul>
							{targetMachineId && (
								<div className='mt-3 flex items-center gap-2 text-sm text-slate-700'>
									<span className='text-xs uppercase tracking-wide text-slate-500 font-semibold'>
										Target
									</span>
									<ArrowRight size={14} className='text-slate-400' />
									<span className='font-medium'>{targetMachineId}</span>
								</div>
							)}
						</div>
					)}

					<div className='mt-5 p-3 rounded-md bg-amber-50 border border-amber-100 text-sm text-amber-900'>
						{isBulk
							? 'If you reschedule, the artisan will need a reprint or instructions for the new slot for each of these orders.'
							: 'If you reschedule, the artisan will need a reprint or instructions for the new slot.'}
					</div>
				</div>

				<div className='px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2'>
					<button
						onClick={onCancel}
						className='px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors'
					>
						Cancel
					</button>
					<button
						onClick={onConfirm}
						className='px-4 py-2 text-sm font-semibold text-white bg-amber-600 rounded-md hover:bg-amber-700 transition-colors shadow-sm'
					>
						Reschedule anyway
					</button>
				</div>
			</div>
		</div>
	);
};

// Default export name kept compatible with CHMScheduleApp's `FrozenPeriodDialog` import.
const FrozenPeriodDialog = React.memo(PrintedRescheduleDialog);
export default FrozenPeriodDialog;
export { PrintedRescheduleDialog };
