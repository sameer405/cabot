import React from 'react';
import { CircularProgress } from '@mui/material';
import { AlertTriangle } from 'lucide-react';

interface AbandonMOsDialogProps {
	open: boolean;
	selectedCount: number;
	source?: 'scheduled' | 'unscheduled';
	isPending: boolean;
	onCancel: () => void;
	onConfirm: () => void;
}

const AbandonMOsDialog: React.FC<AbandonMOsDialogProps> = ({
	open,
	selectedCount,
	source = 'unscheduled',
	isPending,
	onCancel,
	onConfirm,
}) => {
	if (!open) return null;

	return (
		<div
			className='fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[200]'
			onClick={() => {
				if (!isPending) onCancel();
			}}
		>
			<div
				className='bg-white rounded-lg shadow-xl w-[500px] max-w-[90vw] overflow-hidden'
				onClick={(e) => e.stopPropagation()}
			>
				<div className='p-6 border-b border-gray-200 bg-gradient-to-r from-red-50 to-white'>
					<div className='flex items-center gap-3'>
						<AlertTriangle className='text-red-600' size={24} />
						<h3 className='font-bold text-lg text-gray-900'>Abandon MO(s)</h3>
					</div>
				</div>
				<div className='p-6'>
					<div className='mb-6'>
						<p className='text-gray-900 font-semibold text-base mb-2'>
							You are about to remove {selectedCount} {source} MO{selectedCount !== 1 ? 's' : ''} from the
							scheduling application. They will no longer be schedulable.
						</p>
						<p className='text-gray-600 text-sm'>
							Are you sure you want to continue? This action cannot be undone.
						</p>
					</div>
					<div className='flex justify-end gap-3'>
						<button
							onClick={onCancel}
							disabled={isPending}
							className='px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors font-medium disabled:opacity-60 disabled:cursor-not-allowed'
						>
							Cancel
						</button>
						<button
							onClick={onConfirm}
							disabled={isPending}
							className='px-4 py-2 text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors font-medium disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2 min-w-[90px] justify-center'
						>
							{isPending ? <CircularProgress size={16} color='inherit' /> : 'Submit'}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
};

export default React.memo(AbandonMOsDialog);
