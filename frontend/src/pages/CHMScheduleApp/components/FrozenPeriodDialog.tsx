import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface FrozenPeriodDialogProps {
	open: boolean;
	onOverride: () => void;
	onCancel: () => void;
}

const FrozenPeriodDialog: React.FC<FrozenPeriodDialogProps> = ({ open, onOverride, onCancel }) => {
	if (!open) return null;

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
						<h3 className='font-bold text-lg text-gray-900'>Printed MO Warning</h3>
					</div>
				</div>
				<div className='p-6'>
					<p className='text-gray-700 mb-4'>This MO is marked as printed.</p>
					<p className='text-gray-600 text-sm mb-6 italic'>
						Note: Overrides are permitted if there is a material shortage or machine breakdown.
					</p>
					<div className='flex justify-end gap-3'>
						<button
							onClick={onCancel}
							className='px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors font-medium'
						>
							Cancel
						</button>
						<button
							onClick={onOverride}
							className='px-4 py-2 text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors font-medium'
						>
							Override
						</button>
					</div>
				</div>
			</div>
		</div>
	);
};

export default React.memo(FrozenPeriodDialog);
