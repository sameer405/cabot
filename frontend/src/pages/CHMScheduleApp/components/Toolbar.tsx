import React from 'react';
import { CircularProgress, Tooltip, Menu, MenuItem, ListItemText, Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Save, RotateCcw, TrendingDown, Edit, Eye, CheckCircle, Lock, CalendarClock, ChevronDown, Undo2, User, Palmtree } from 'lucide-react';
import { Changeovers, ScheduleFacilityCode, ScheduleSite, SchedulePageLocation } from '../types';
import { TOOLBAR_MESSAGES } from './toolbarMessages';
import { AutoScheduleMode } from '../../../hooks/useAutoSchedule';
import usePlannerIdentity from '../../../hooks/usePlannerIdentity';
import { PLANNER_IDENTITY_LABEL } from '../../../utils/constants';
import VacationDialog from './VacationDialog';

const VIOLET = '#7c3aed';

const STEPS: { mode: AutoScheduleMode; description: string }[] = [
	{ mode: 'step1', description: 'Match SKU' },
	{ mode: 'step2', description: 'Match Style-Color' },
	{ mode: 'step3', description: 'Match Style-Size' },
	{ mode: 'step4', description: 'Match Product Family' },
];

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
	onAutoSchedule: (mode: AutoScheduleMode) => void;
	/** Undo the most recent auto-schedule run (Task 3 rollback). */
	onRollbackAutoSchedule: () => void;
	isRollingBackAutoSchedule: boolean;
	/** True only when there's a fresh auto-schedule run that can be undone. */
	canRollbackAutoSchedule: boolean;
	isLoadingIntermediateSchedule: boolean;
	selectedLocations: ScheduleFacilityCode[];
	onToggleLocation: (facility: ScheduleFacilityCode) => void;
	/** When set (Northfield / Waterbury tab), the location row is hidden; facility is implied by the route. */
	scheduleLocation?: SchedulePageLocation;
	/** Multi-user "My Machines" toggle. When true, only the current planner's machines are visible. */
	myMachinesOnly?: boolean;
	onToggleMyMachinesOnly?: () => void;
}

const getStepLabel = (mode: AutoScheduleMode | null): string => {
	if (!mode) return '';
	return `Step ${mode.replace('step', '')}`;
};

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
	onAutoSchedule,
	onRollbackAutoSchedule,
	isRollingBackAutoSchedule,
	canRollbackAutoSchedule,
	isLoadingIntermediateSchedule,
	selectedLocations,
	onToggleLocation,
	scheduleLocation,
	myMachinesOnly = false,
	onToggleMyMachinesOnly,
}) => {
	const toolbarBusy =
		isSaving || isFinalizing || isResetting || isAutoScheduling || isRollingBackAutoSchedule || isLoadingIntermediateSchedule;

	// Planner identity — drives Edit-Mode gating and the chip below.
	// If scheduleLocation is undefined (Toolbar used outside a site route), fall back to original
	// no-gating behaviour so legacy contexts keep working.
	const { identity, canEnterEditMode, openModal: openIdentityModal, vacationCoverage } = usePlannerIdentity();
	const [vacationOpen, setVacationOpen] = React.useState(false);
	const canEdit = scheduleLocation ? canEnterEditMode(scheduleLocation) : true;
	const plannerLabel = identity ? PLANNER_IDENTITY_LABEL[identity] : '—';
	const editModeTooltip = (() => {
		if (canEdit) return '';
		if (identity === 'other') return 'View-only mode. Click the Planner chip to switch identity.';
		if (scheduleLocation === ScheduleSite.Waterbury) return 'View-only for your role — WTBY is managed by Kari.';
		if (scheduleLocation === ScheduleSite.Northfield) return 'View-only for your role on NFLD.';
		return 'View-only mode.';
	})();
	const fullNumberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
	const compactNumberFormatter = new Intl.NumberFormat('en-US', {
		notation: 'compact',
		compactDisplay: 'short',
		maximumFractionDigits: 1,
	});
	const formatFullInt = (value: number) => fullNumberFormatter.format(Math.round(value));
	const formatCompactInt = (value: number) => compactNumberFormatter.format(Math.round(value));

	const [menuAnchorEl, setMenuAnchorEl] = React.useState<HTMLElement | null>(null);
	const menuOpen = Boolean(menuAnchorEl);

	const handleMenuOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
		setMenuAnchorEl(e.currentTarget);
	};
	const handleMenuClose = () => setMenuAnchorEl(null);

	const handleStep = (mode: AutoScheduleMode) => {
		handleMenuClose();
		onAutoSchedule(mode);
	};

	return (
		<div className='bg-white border-b border-gray-200 px-6 py-3'>
			<div className='flex items-center justify-between'>
				<div className='flex items-center gap-1.5'>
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
						<Tooltip title={editModeTooltip} arrow disableHoverListener={!editModeTooltip}>
							<span>
								<button
									onClick={() => !shuffleMode && canEdit && onShuffleModeToggle()}
									disabled={toolbarBusy || shuffleMode || !canEdit}
									className={`relative flex items-center gap-2 px-4 py-1.5 rounded-md font-medium text-sm transition-all duration-200 ${
										shuffleMode
											? 'bg-indigo-600 text-white shadow-sm cursor-default'
											: !canEdit
												? 'text-gray-400 cursor-not-allowed'
												: 'text-gray-600 hover:text-gray-900 cursor-pointer'
									} ${toolbarBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
									aria-label='Edit Mode'
								>
									{!canEdit ? <Lock size={16} /> : <Edit size={16} />}
									<span>Edit Mode</span>
								</button>
							</span>
						</Tooltip>
					</div>

					{/* Edit-mode actions — hidden entirely in View Only mode so the bar stays clean */}
					{shuffleMode && (
						<>
							<div className='w-px h-9 bg-gray-200 mx-1' aria-hidden />

							{/* Save — primary */}
							<Tooltip title={TOOLBAR_MESSAGES.SAVE_ENABLED} arrow>
								<span>
									<button
										onClick={onSave}
										disabled={toolbarBusy || !canEdit}
										className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
											!toolbarBusy && canEdit
												? 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
												: 'bg-gray-200 text-gray-400 cursor-not-allowed'
										}`}
									>
										<Save size={16} />
										{isSaving ? 'Saving...' : 'Save'}
									</button>
								</span>
							</Tooltip>

							{/* Finalize — primary */}
							<Tooltip title={TOOLBAR_MESSAGES.FINALIZE_ENABLED} arrow>
								<span>
									<button
										onClick={onFinalize}
										disabled={toolbarBusy || !canEdit}
										className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
											!toolbarBusy && canEdit
												? 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
												: 'bg-gray-200 text-gray-400 cursor-not-allowed'
										}`}
									>
										<CheckCircle size={16} />
										{isFinalizing ? 'Finalizing...' : 'Finalize'}
									</button>
								</span>
							</Tooltip>

							{/* Reset — secondary, icon-only */}
							<Tooltip title={isResetting ? 'Resetting…' : TOOLBAR_MESSAGES.RESET} arrow>
								<span>
									<button
										onClick={onUndo}
										disabled={toolbarBusy || !canEdit}
										aria-label='Reset'
										className={`flex items-center justify-center h-10 w-10 rounded-lg transition-colors ${
											!toolbarBusy && canEdit
												? 'text-gray-600 hover:bg-gray-100 cursor-pointer'
												: 'text-gray-300 cursor-not-allowed'
										}`}
									>
										{isResetting ? <CircularProgress size={16} sx={{ color: 'inherit' }} /> : <RotateCcw size={18} />}
									</button>
								</span>
							</Tooltip>

							<div className='w-px h-9 bg-gray-200 mx-1' aria-hidden />

							{/* Auto-Schedule dropdown — primary */}
							<Tooltip title={TOOLBAR_MESSAGES.AUTO_SCHEDULE} arrow>
								<span>
									<button
										type='button'
										onClick={handleMenuOpen}
										disabled={toolbarBusy || !canEdit}
										className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
											!toolbarBusy && canEdit
												? 'bg-violet-600 text-white hover:bg-violet-700 cursor-pointer'
												: 'bg-gray-200 text-gray-400 cursor-not-allowed'
										}`}
									>
										{isAutoScheduling ? (
											<CircularProgress size={16} sx={{ color: 'inherit' }} />
										) : (
											<CalendarClock size={16} className='shrink-0' aria-hidden />
										)}
										<span>
											{isAutoScheduling
												? `Auto-Scheduling ${getStepLabel(autoScheduleModeInFlight)}…`
												: 'Auto-Schedule'}
										</span>
										{!isAutoScheduling && <ChevronDown size={14} className='shrink-0' />}
									</button>
								</span>
							</Tooltip>

							<Menu
								anchorEl={menuAnchorEl}
								open={menuOpen}
								onClose={handleMenuClose}
								anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
								transformOrigin={{ vertical: 'top', horizontal: 'left' }}
								slotProps={{
									paper: {
										sx: {
											mt: 0.5,
											minWidth: 240,
											boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
											borderRadius: 2,
											border: '1px solid',
											borderColor: 'divider',
											overflow: 'hidden',
										},
									},
								}}
							>
								{STEPS.map((step, i) => (
									<MenuItem
										key={step.mode}
										onClick={() => handleStep(step.mode)}
										sx={{
											px: 2,
											py: 1.25,
											gap: 1.5,
											alignItems: 'flex-start',
											'&:hover': { bgcolor: alpha(VIOLET, 0.06) },
										}}
									>
										<Box
											sx={{
												width: 22,
												height: 22,
												borderRadius: '50%',
												bgcolor: alpha(VIOLET, 0.1),
												color: VIOLET,
												display: 'flex',
												alignItems: 'center',
												justifyContent: 'center',
												fontSize: '0.65rem',
												fontWeight: 700,
												flexShrink: 0,
												mt: 0.2,
											}}
										>
											{i + 1}
										</Box>
										<ListItemText
											primary={`Step ${i + 1}`}
											secondary={step.description}
											primaryTypographyProps={{ fontWeight: 600, fontSize: '0.875rem', lineHeight: 1.4 }}
											secondaryTypographyProps={{ fontSize: '0.75rem', lineHeight: 1.4 }}
										/>
									</MenuItem>
								))}
							</Menu>

							{/* Undo Auto-Schedule — secondary, icon-only single-step rollback */}
							<Tooltip
								title={
									canRollbackAutoSchedule
										? 'Undo the last auto-schedule run (restore the schedule from just before it)'
										: 'Nothing to undo — run an auto-schedule first'
								}
								arrow
							>
								<span>
									<button
										type='button'
										onClick={onRollbackAutoSchedule}
										disabled={toolbarBusy || !canEdit || !canRollbackAutoSchedule}
										aria-label='Undo Auto-Schedule'
										className={`flex items-center justify-center h-10 w-10 rounded-lg transition-colors ${
											!toolbarBusy && canEdit && canRollbackAutoSchedule
												? 'text-violet-700 hover:bg-violet-50 cursor-pointer'
												: 'text-gray-300 cursor-not-allowed'
										}`}
									>
										{isRollingBackAutoSchedule ? (
											<CircularProgress size={16} sx={{ color: 'inherit' }} />
										) : (
											<Undo2 size={18} className='shrink-0' aria-hidden />
										)}
									</button>
								</span>
							</Tooltip>
						</>
					)}

					{/* "My Machines" toggle — view filter, shown in both modes (only for Kari/Mark) */}
					{(identity === 'kari' || identity === 'mark') && onToggleMyMachinesOnly && (
						<>
						<div className='w-px h-9 bg-gray-200 mx-1' aria-hidden />
						<Tooltip
							title={
								myMachinesOnly
									? `Showing only ${PLANNER_IDENTITY_LABEL[identity]}'s machines. Click to show all.`
									: `Click to hide other planners' machines.`
							}
							arrow
						>
							<button
								type='button'
								onClick={onToggleMyMachinesOnly}
								disabled={toolbarBusy}
								className={`flex items-center gap-2 px-3 py-2 rounded-lg font-medium text-sm transition-colors ${
									myMachinesOnly
										? 'bg-amber-500 text-white hover:bg-amber-600'
										: 'bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200'
								} ${toolbarBusy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
								aria-pressed={myMachinesOnly}
							>
								<User size={14} className='shrink-0' />
								<span>My Machines</span>
								<span
									className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${
										myMachinesOnly ? 'bg-white' : 'bg-gray-400'
									}`}
								/>
							</button>
						</Tooltip>
						</>
					)}

					{!scheduleLocation && (
						<div className='flex items-center gap-2 ml-1'>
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
					{/* Vacation coverage indicator — shows when a vacation override is active */}
					{vacationCoverage && (identity === 'kari' || identity === 'mark') && (
						<Tooltip
							title={
								identity === vacationCoverage.onVacation
									? `You're marked on vacation — view-only. ${PLANNER_IDENTITY_LABEL[vacationCoverage.covering]} is covering all machines.`
									: `${PLANNER_IDENTITY_LABEL[vacationCoverage.onVacation]} is on vacation — you have edit access to all machines (both factories).`
							}
							arrow
						>
							<div
								className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
									identity === vacationCoverage.onVacation
										? 'bg-slate-100 text-slate-600 border-slate-200'
										: 'bg-amber-50 text-amber-700 border-amber-300'
								}`}
							>
								<Palmtree size={13} className='shrink-0' />
								<span className='whitespace-nowrap'>
									{identity === vacationCoverage.onVacation
										? 'On vacation · view-only'
										: `Covering ${PLANNER_IDENTITY_LABEL[vacationCoverage.onVacation]}`}
								</span>
							</div>
						</Tooltip>
					)}

					{/* Discreet Vacation Mode entry — only for Kari/Mark */}
					{(identity === 'kari' || identity === 'mark') && (
						<Tooltip title='Vacation Mode — hand machines to the other planner while away' arrow>
							<button
								type='button'
								onClick={() => setVacationOpen(true)}
								aria-label='Vacation Mode'
								className='flex items-center justify-center h-9 w-9 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer'
							>
								<Palmtree size={16} />
							</button>
						</Tooltip>
					)}

					{/* Planner identity chip — click to open the switch modal */}
					<Tooltip title='Click to switch planner identity' arrow>
						<button
							type='button'
							onClick={openIdentityModal}
							className='bg-slate-50 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-200 cursor-pointer flex items-center gap-2 transition-colors'
							aria-label='Switch planner identity'
						>
							<User size={14} className='text-slate-600 shrink-0' />
							<div className='flex flex-col items-start leading-tight text-left'>
								<span className='text-xs text-slate-500 font-medium'>Planner</span>
								<span className='text-md font-bold text-slate-900 whitespace-nowrap'>{plannerLabel}</span>
							</div>
						</button>
					</Tooltip>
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

			<VacationDialog open={vacationOpen} onClose={() => setVacationOpen(false)} />
		</div>
	);
};

export default React.memo(Toolbar);
