import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { ScheduledMO } from '../types';

interface MoveToUnscheduledDialogProps {
	open: boolean;
	mo: ScheduledMO | null;
	onConfirm: () => void;
	onCancel: () => void;
}

const MoveToUnscheduledDialog: React.FC<MoveToUnscheduledDialogProps> = ({ open, mo, onConfirm, onCancel }) => {
	if (!open || !mo) return null;

	return (
		<div
			className='fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[200]'
			onClick={onCancel}
		>
			<div
				className='bg-white rounded-lg shadow-xl w-[500px] max-w-[90vw] overflow-hidden'
				onClick={(e) => e.stopPropagation()}
			>
				<div className='p-6 border-b border-gray-200 bg-gradient-to-r from-orange-50 to-white'>
					<div className='flex items-center gap-3'>
						<AlertTriangle className='text-orange-600' size={24} />
						<h3 className='font-bold text-lg text-gray-900'>Move to Unscheduled</h3>
					</div>
				</div>
				<div className='p-6'>
					<p className='text-gray-700 mb-4'>
						Are you sure you want to move <span className='font-bold font-mono'>{mo.id}</span> to the
						unscheduled list?
					</p>
					<div className='bg-gray-50 rounded-md p-4 mb-6'>
						<ul className='text-sm text-gray-700 space-y-2 list-disc list-inside'>
							<li>This MO will be removed from the Gantt chart</li>
							<li>This MO will be added to the unscheduled list</li>
							<li>
								All MOs to the right on machine <span className='font-mono font-semibold'>{mo.machineId}</span> will shift left to fill the gap
							</li>
						</ul>
					</div>
					<div className='flex justify-end gap-3'>
						<button
							onClick={onCancel}
							className='px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors font-medium'
						>
							Cancel
						</button>
						<button
							onClick={onConfirm}
							className='px-4 py-2 text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors font-medium'
						>
							Move to Unscheduled
						</button>
					</div>
				</div>
			</div>
		</div>
	);
};

export default React.memo(MoveToUnscheduledDialog);
