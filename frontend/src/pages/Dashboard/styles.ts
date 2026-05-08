// Centralised design tokens for the dashboard. Vercel/Linear-leaning palette.
// Don't reuse the legacy MUI theme — these tokens drive every dashboard surface.

export const colors = {
	bg: '#fafafa',
	bgDeep: '#f5f5f5',
	surface: '#ffffff',
	surfaceMuted: '#f5f5f5',

	border: '#ededed',
	borderStrong: '#d4d4d4',
	borderFocus: '#0a0a0a',

	text: '#0a0a0a',
	textMuted: '#525252',
	textSubtle: '#737373',
	textFaint: '#a3a3a3',
	textInverted: '#ffffff',

	accent: '#0a0a0a',
	accentText: '#ffffff',
	indigo: '#4f46e5',

	success: '#10b981',
	successBg: '#ecfdf5',
	successBorder: '#a7f3d0',

	warning: '#f59e0b',
	warningBg: '#fffbeb',
	warningBorder: '#fde68a',

	error: '#ef4444',
	errorBg: '#fef2f2',
	errorBorder: '#fecaca',

	info: '#3b82f6',
	infoBg: '#eff6ff',
	infoBorder: '#bfdbfe',

	violet: '#7c3aed',
	violetBg: '#f5f3ff',
} as const;

export const radii = {
	sm: 6,
	md: 8,
	lg: 12,
	xl: 16,
} as const;

export const shadows = {
	sm: '0 1px 2px rgba(15, 23, 42, 0.04)',
	md: '0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.04)',
	pop: '0 8px 24px rgba(15, 23, 42, 0.10)',
	focus: '0 0 0 3px rgba(10, 10, 10, 0.08)',
} as const;

export const fontFamily = {
	sans: '"Inter", "Source Sans 3", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
	mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
} as const;

export const stateColors = {
	running: { fg: colors.success, bg: colors.successBg, border: colors.successBorder },
	changeover: { fg: colors.warning, bg: colors.warningBg, border: colors.warningBorder },
	down: { fg: colors.error, bg: colors.errorBg, border: colors.errorBorder },
	idle: { fg: colors.textSubtle, bg: colors.surfaceMuted, border: colors.border },
} as const;

export const changeoverKindColors = {
	size: { fg: '#b91c1c', bg: '#fee2e2', border: '#fca5a5' },
	color: { fg: '#0e7490', bg: '#ecfeff', border: '#a5f3fc' },
	style: { fg: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
} as const;
