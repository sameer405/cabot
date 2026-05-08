export const TOOLBAR_MESSAGES = {
	ENTER_EDIT_MODE: 'Switch to Edit Mode to make changes to the schedule',
	EXIT_EDIT_MODE: 'Switch back to View Mode (read-only)',
	SAVE_ENABLED: 'Save current changes to the edited schedule. You can continue editing after saving',
	SAVE_DISABLED: 'Available only in Edit Mode',
	FINALIZE_ENABLED: 'Finalize the schedule',
	FINALIZE_DISABLED: 'Available only in Edit Mode',
	RESET: 'Reset and go back to the original schedule state',
	AUTO_SCHEDULE: 'Run the project pipeline to regenerate schedule outputs',
	AUTO_SCHEDULE_DISABLED: 'Available only in Edit Mode',
	CHANGEOVERS: 'Click to view detailed changeover statistics',
} as const;
