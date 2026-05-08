import React from 'react';
import { X } from 'lucide-react';
import { ScheduledMO } from '../types';
import { getPriorityColor, getPriorityLabel } from '../utils';

interface MODetailsPanelProps {
	selectedMO: ScheduledMO | null;
	onClose: () => void;
	onMoveToUnscheduled?: (mo: ScheduledMO) => void;
}

const MODetailsPanel: React.FC<MODetailsPanelProps> = ({ selectedMO, onClose, onMoveToUnscheduled }) => {
	if (!selectedMO) return null;

	return (
		<div className='w-80 bg-white border-l flex flex-col'>
			<div className='p-4 border-b'>
				<div className='flex items-center justify-between mb-2'>
					<h3 className='font-bold'>MO Details</h3>
					<button onClick={onClose}>
						<X size={18} />
					</button>
				</div>
			</div>

			<div className='flex-1 overflow-y-auto p-4 space-y-4'>
				<div>
					<div className='text-xs text-gray-500 mb-1'>MO Number</div>
					<div className='font-mono font-bold'>{selectedMO.id}</div>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>SKU</div>
					<div className='font-medium'>{selectedMO.sku}</div>
				</div>

				<div className='grid grid-cols-2 gap-4'>
					<div>
						<div className='text-xs text-gray-500 mb-1'>Style</div>
						<div className='font-medium'>{selectedMO.style}</div>
					</div>
					<div>
						<div className='text-xs text-gray-500 mb-1'>Quantity</div>
						<div className='font-medium'>{selectedMO.quantity}</div>
					</div>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>Priority</div>
					<span
						className='inline-block px-3 py-1 rounded-full text-sm font-medium'
						style={{
							backgroundColor: getPriorityColor(selectedMO.priority) + '20',
							color: getPriorityColor(selectedMO.priority),
						}}
					>
						{getPriorityLabel(selectedMO.priority)}
					</span>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>Machine</div>
					<div className='font-medium'>{selectedMO.machineId}</div>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>Start Time</div>
					<div className='font-medium'>{selectedMO.startTime.toLocaleString()}</div>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>End Time</div>
					<div className='font-medium'>{selectedMO.endTime.toLocaleString()}</div>
				</div>

				<div>
					<div className='text-xs text-gray-500 mb-1'>Duration</div>
					<div className='font-medium'>{selectedMO.duration.toFixed(1)} hours</div>
				</div>

				<div className='pt-4 space-y-2'>
					<button
						onClick={() => {
							if (onMoveToUnscheduled) {
								onMoveToUnscheduled(selectedMO);
							}
						}}
						className='w-full px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 font-medium'
					>
						Move to Unscheduled
					</button>
				</div>
			</div>
		</div>
	);
};

export default React.memo(MODetailsPanel);
