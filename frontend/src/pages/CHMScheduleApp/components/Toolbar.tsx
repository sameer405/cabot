import React from 'react';
import { CircularProgress, Tooltip } from '@mui/material';
import { Save, RotateCcw, TrendingDown, Edit, Eye, CheckCircle, Lock, CalendarClock } from 'lucide-react';
import { Changeovers, ScheduleFacilityCode, SchedulePageLocation } from '../types';
import { TOOLBAR_MESSAGES } from './toolbarMessages';
import { AutoScheduleMode } from '../../../hooks/useAutoSchedule';

interface ToolbarProps {
	scheduledCount: number;
	unscheduledCount: number;
	changeovers: Changeovers;
	scheduledQuantity: number;
	unscheduledQuantity: number;
	onSave: () => void;
	onFinalize: () => void;
	onUndo: () => void;
	onChangeoverClick: () => void;
	shuffleMode: boolean;
	onShuffleModeToggle: () => void;
	isSaving: boolean;
	isFinalizing: boolean;
	isResetting: boolean;
	isAutoScheduling: boolean;
	autoScheduleModeInFlight: AutoScheduleMode | null;
	onAutoSchedulePrimary: () => void;
	onAutoScheduleNormal: () => void;
	isLoadingIntermediateSchedule: boolean;
	selectedLocations: ScheduleFacilityCode[];
	onToggleLocation: (facility: ScheduleFacilityCode) => void;
	/** When set (Northfield / Waterbury tab), the location row is hidden; facility is implied by the route. */
	scheduleLocation?: SchedulePageLocation;
}

const Toolbar: React.FC<ToolbarProps> = ({
	scheduledCount,
	unscheduledCount,
	scheduledQuantity,
	unscheduledQuantity,
	changeovers,
	onSave,
	onFinalize,
	onUndo,
	onChangeoverClick,
	shuffleMode,
	onShuffleModeToggle,
	isSaving,
	isFinalizing,
	isResetting,
	isAutoScheduling,
	autoScheduleModeInFlight,
	onAutoSchedulePrimary,
	onAutoScheduleNormal,
	isLoadingIntermediateSchedule,
	selectedLocations,
	onToggleLocation,
	scheduleLocation,
}) => {
	const toolbarBusy = isSaving || isFinalizing || isResetting || isAutoScheduling || isLoadingIntermediateSchedule;
	const fullNumberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
	const compactNumberFormatter = new Intl.NumberFormat('en-US', {
		notation: 'compact',
		compactDisplay: 'short',
		maximumFractionDigits: 1,
	});
	const formatFullInt = (value: number) => fullNumberFormatter.format(Math.round(value));
	const formatCompactInt = (value: number) => compactNumberFormatter.format(Math.round(value));

	return (
		<div className='bg-white border-b border-gray-200 px-6 py-3'>
			<div className='flex items-center justify-between'>
				<div className='flex items-center gap-2'>
					{/* Segmented Control for Edit/View Mode */}
					<div className='flex items-center bg-gray-100 rounded-lg p-1 border border-gray-200'>
						<button
							onClick={() => shuffleMode && onShuffleModeToggle()}
							disabled={toolbarBusy || !shuffleMode}
							className={`relative flex items-center gap-2 px-4 py-1.5 rounded-md font-medium text-sm transition-all duration-200 ${
								!shuffleMode
									? 'bg-indigo-600 text-white shadow-sm cursor-default'
									: 'text-gray-600 hover:text-gray-900 cursor-pointer'
							} ${toolbarBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
							aria-label='View Mode'
						>
							<Eye size={16} />
							<span>View Only Mode</span>
							{!shuffleMode && <Lock size={12} className='text-indigo-200 ml-0.5' />}
						</button>
						<button
							onClick={() => !shuffleMode && onShuffleModeToggle()}
							disabled={toolbarBusy || shuffleMode}
							className={`relative flex items-center gap-2 px-4 py-1.5 rounded-md font-medium text-sm transition-all duration-200 ${
								shuffleMode
									? 'bg-indigo-600 text-white shadow-sm cursor-default'
									: 'text-gray-600 hover:text-gray-900 cursor-pointer'
							} ${toolbarBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
							aria-label='Edit Mode'
						>
							<Edit size={16} />
							<span>Edit Mode</span>
						</button>
					</div>

					<Tooltip title={shuffleMode ? TOOLBAR_MESSAGES.SAVE_ENABLED : TOOLBAR_MESSAGES.SAVE_DISABLED} arrow>
						<span>
							<button
								onClick={onSave}
								disabled={!shuffleMode || toolbarBusy}
								className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
									shuffleMode && !toolbarBusy
										? 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
										: 'bg-gray-300 text-gray-500 cursor-not-allowed'
								}`}
							>
								<Save size={16} />
								{isSaving ? 'Saving...' : 'Save'}
							</button>
						</span>
					</Tooltip>

					<Tooltip
						title={shuffleMode ? TOOLBAR_MESSAGES.FINALIZE_ENABLED : TOOLBAR_MESSAGES.FINALIZE_DISABLED}
						arrow
					>
						<span>
							<button
								onClick={onFinalize}
								disabled={!shuffleMode || toolbarBusy}
								className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
									shuffleMode && !toolbarBusy
										? 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
										: 'bg-gray-300 text-gray-500 cursor-not-allowed'
								}`}
							>
								<CheckCircle size={16} />
								{isFinalizing ? 'Finalizing...' : 'Finalize'}
							</button>
						</span>
					</Tooltip>

					<Tooltip title={shuffleMode ? TOOLBAR_MESSAGES.RESET : TOOLBAR_MESSAGES.SAVE_DISABLED} arrow>
						<span>
							<button
								onClick={onUndo}
								disabled={!shuffleMode || toolbarBusy}
								className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
									shuffleMode && !toolbarBusy
										? 'bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer'
										: 'bg-gray-200 text-gray-400 cursor-not-allowed'
								}`}
							>
								<RotateCcw size={16} />
								{isResetting ? 'Resetting...' : 'Reset'}
							</button>
						</span>
					</Tooltip>

					<Tooltip
						title={shuffleMode ? TOOLBAR_MESSAGES.AUTO_SCHEDULE : TOOLBAR_MESSAGES.AUTO_SCHEDULE_DISABLED}
						arrow
					>
						<div className='flex items-center gap-2'>
							<span>
								<button
									type='button'
									onClick={onAutoSchedulePrimary}
									disabled={!shuffleMode || toolbarBusy}
									className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
										shuffleMode && !toolbarBusy
											? 'bg-violet-600 text-white hover:bg-violet-700 cursor-pointer'
											: 'bg-gray-300 text-gray-500 cursor-not-allowed'
									}`}
								>
									{isAutoScheduling && autoScheduleModeInFlight === 'primary' ? (
										<CircularProgress size={16} />
									) : (
										<CalendarClock size={16} className='shrink-0' aria-hidden />
									)}
									{isAutoScheduling && autoScheduleModeInFlight === 'primary'
										? 'Primary Auto Scheduling...'
										: 'Primary Auto Schedule'}
								</button>
							</span>
							<span>
								<button
									type='button'
									onClick={onAutoScheduleNormal}
									disabled={!shuffleMode || toolbarBusy}
									className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium border transition-colors ${
										shuffleMode && !toolbarBusy
											? 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50 cursor-pointer'
											: 'bg-gray-200 text-gray-500 border-gray-300 cursor-not-allowed'
									}`}
								>
									{isAutoScheduling && autoScheduleModeInFlight === 'normal' ? (
										<CircularProgress size={16} />
									) : (
										<CalendarClock size={16} className='shrink-0' aria-hidden />
									)}
									{isAutoScheduling && autoScheduleModeInFlight === 'normal'
										? 'Normal Auto Scheduling...'
										: 'Normal Auto Schedule'}
								</button>
							</span>
						</div>
					</Tooltip>

					{!scheduleLocation && (
						<div className='flex items-center gap-2 ml-2'>
							<span className='text-sm font-medium text-gray-700'>Location:</span>
							<div className='flex items-center bg-gray-100 rounded-lg p-1 border border-gray-200'>
								<button
									type='button'
									disabled={toolbarBusy}
									onClick={() => onToggleLocation(ScheduleFacilityCode.NFLD)}
									className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
										selectedLocations.includes(ScheduleFacilityCode.NFLD)
											? 'bg-indigo-600 text-white'
											: 'text-gray-600 hover:text-gray-900'
									}`}
								>
									NFDL
								</button>
								<button
									type='button'
									disabled={toolbarBusy}
									onClick={() => onToggleLocation(ScheduleFacilityCode.WTBY)}
									className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
										selectedLocations.includes(ScheduleFacilityCode.WTBY)
											? 'bg-indigo-600 text-white'
											: 'text-gray-600 hover:text-gray-900'
									}`}
								>
									WTBY
								</button>
							</div>
						</div>
					)}
				</div>

				<div className='flex items-center gap-3'>
					<Tooltip title={`Count: ${formatFullInt(scheduledCount)}`} arrow>
						<div className='bg-blue-50 px-4 py-2 rounded-lg border border-blue-200 cursor-pointer'>
							<div className='text-xs text-blue-600 font-medium'>Scheduled Qty</div>
							<div className='text-md font-bold text-blue-900 whitespace-nowrap'>
								{formatCompactInt(scheduledQuantity)}
							</div>
						</div>
					</Tooltip>
					<Tooltip title={`Count: ${formatFullInt(unscheduledCount)}`} arrow>
						<div className='bg-orange-50 px-4 py-2 rounded-lg border border-orange-200 cursor-pointer'>
							<div className='text-xs text-orange-600 font-medium'>Unscheduled Qty</div>
							<div className='text-md font-bold text-orange-900 whitespace-nowrap'>
								{formatCompactInt(unscheduledQuantity)}
							</div>
						</div>
					</Tooltip>
					<Tooltip title={TOOLBAR_MESSAGES.CHANGEOVERS} arrow>
						<div
							className={`bg-red-50 px-4 py-2 rounded-lg border border-red-200 transition-colors ${
								toolbarBusy
									? 'opacity-50 cursor-not-allowed pointer-events-none'
									: 'cursor-pointer hover:bg-red-100'
							}`}
							onClick={() => !toolbarBusy && onChangeoverClick()}
						>
							<div className='text-xs text-red-600 font-medium flex items-center gap-1'>
								Changeovers
								<TrendingDown size={12} />
							</div>
							<div className='text-md font-bold text-red-900'>{formatCompactInt(changeovers.total)}</div>
						</div>
					</Tooltip>
				</div>
			</div>
		</div>
	);
};

export default React.memo(Toolbar);
