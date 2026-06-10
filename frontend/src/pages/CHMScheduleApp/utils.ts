import { Machine, ScheduledMO, QueueMO } from './types';

// Utility functions to extract machine hierarchy attributes
export const getMachineSeries = (machineId: string): string => {
	const match = machineId.match(/^([A-Z])(\d+)/);
	if (match) {
		return `${match[1]}${match[2][0]}`;
	}
	return 'Unknown';
};

export const getMachineSet = (machine: Machine): string => {
	// Set can be derived from location + config combination
	// For now, use location as set identifier
	return machine.facility || 'Unknown';
};

export const getMachineZone = (machine: Machine): string => {
	// Zone can be derived from machine config or location pattern
	// For now, use machine config as zone identifier
	return machine.config || 'Unknown';
};

// Color palette for machine configurations (8 different configs)
// These are light, pastel colors that work well as background tints
// Can be easily adjusted later for custom color schemes
const MACHINE_CONFIG_COLORS: Record<string, string> = {
	M01: '#E3F2FD', // Light blue
	M02: '#F3E5F5', // Light purple
	M03: '#E8F5E9', // Light green
	M04: '#FFF3E0', // Light orange
	M05: '#FCE4EC', // Light pink
	M06: '#E0F2F1', // Light teal
	M07: '#FFF9C4', // Light yellow
	M08: '#F1F8E9', // Light lime
};

// Fallback colors for any configs not in the above list
const FALLBACK_CONFIG_COLORS = [
	'#E3F2FD', // Light blue
	'#F3E5F5', // Light purple
	'#E8F5E9', // Light green
	'#FFF3E0', // Light orange
	'#FCE4EC', // Light pink
	'#E0F2F1', // Light teal
	'#FFF9C4', // Light yellow
	'#F1F8E9', // Light lime
];

/**
 * Get background color for machine configuration
 * Returns a light tint color based on the machine's config
 * @param config - Machine configuration string (e.g., "M07", "M08")
 * @returns Hex color string for the background tint
 */
export const getMachineConfigColor = (config: string | undefined | null): string => {
	if (!config) {
		return '#FFFFFF'; // White for unknown configs
	}

	// Check if we have a predefined color for this config
	if (MACHINE_CONFIG_COLORS[config]) {
		return MACHINE_CONFIG_COLORS[config];
	}

	// For configs not in our predefined list, generate a consistent color
	// Use a hash function to always return the same color for the same config
	let hash = 0;
	for (let i = 0; i < config.length; i++) {
		hash = config.charCodeAt(i) + ((hash << 5) - hash);
		hash = hash | 0;
	}

	const colorIndex = Math.abs(hash) % FALLBACK_CONFIG_COLORS.length;
	return FALLBACK_CONFIG_COLORS[colorIndex];
};

// Color cache to ensure absolute uniqueness - tracks assigned colors per SKU
const colorCache = new Map<string, string>();

// Dedicated colors for non-run event types.
// Customer-specified changeover palette (Kari, 2026-06-07): size=green, color=yellow, style=cyan.
const CHANGEOVER_COLORS = {
	size: '#2AD95D', // Green — size change
	color: '#FFFD55', // Yellow — color change
	style: '#33CEFF', // Cyan — style change
} as const;

// Reserved colors for specific event types - these should not be used for run events
const reservedColors = ['#808080', CHANGEOVER_COLORS.size, CHANGEOVER_COLORS.color, CHANGEOVER_COLORS.style]; // Gray + changeover colors

/**
 * Interpret a printed-flag value from any data source into a boolean.
 *
 * The MO-status sync (mo_status_1.csv) stores `is_printed` as the *string* "1.0"
 * (a float serialized by pandas), not "1" or the integer 1. The previous
 * string-branch only matched the literal "1"/"yes"/"true", so "1.0" fell through
 * to `false` and every card read "not printed" even after the data was wired.
 * Coerce numeric-looking strings via Number() so "1", "1.0", and 1 all count as
 * printed, while "", "none", "nan", "0", "0.0" stay false.
 */
export const parsePrintedFlag = (value: unknown): boolean => {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'number') return value === 1;
	if (typeof value === 'string') {
		const normalized = value.trim().toLowerCase();
		if (normalized === '' || normalized === 'none' || normalized === 'nan') return false;
		if (normalized === 'true' || normalized === 'yes' || normalized === 'y') return true;
		const num = Number(normalized);
		return !Number.isNaN(num) && num === 1;
	}
	return false;
};

/**
 * Normalizes an MO identifier so the schedule's `originalMo` and the status table's
 * `mo` join regardless of float-vs-int string formatting. pandas may serialize an MO
 * number as "3436507.0"; the schedule carries "3436507". Trim, then drop a trailing
 * run of decimal zeros. (Canonical home; useMOStatus re-exports for back-compat.)
 */
export const normalizeMoKey = (value: unknown): string =>
	String(value ?? '')
		.trim()
		.replace(/\.0+$/, '');

/**
 * Clear the printed flag across every Gantt segment of the given MOs (BUG-009).
 *
 * One manufacturing order can render as several segments (changeover / run / downtime
 * rows) that share a single `originalMo` and a single physical shop-floor ticket. When
 * that MO is moved to a different machine the ticket is invalid, so all of its segments
 * must flip to un-printed together — keying off the segment `id` would miss the others.
 *
 * `moKeys` holds normalized MO numbers (see normalizeMoKey). Returns a new array; rows
 * that don't match or are already un-printed are returned unchanged (referentially equal).
 */
export const clearPrintedForMos = (mos: ScheduledMO[], moKeys: Set<string>): ScheduledMO[] => {
	if (moKeys.size === 0) return mos;
	return mos.map((mo) =>
		moKeys.has(normalizeMoKey(mo.originalMo)) && mo.printed ? { ...mo, printed: false } : mo,
	);
};

// MO month label must reflect the release month (`batch` column, YYYYMMDD), not the
// scheduled month — a June MO scheduled into July still labels as "June" (CI-2447).
// `batch` is 0 for downtime/changeover and some running MOs, and may arrive as a
// number or a float-formatted string ("20260423.0"); fall back to the scheduled date
// only when no valid batch exists.
export const getMoMonthName = (csvRow: Record<string, any> | undefined, fallbackDate: Date | undefined): string => {
	const raw = String(csvRow?.batch ?? csvRow?.set_batch ?? '').trim();
	const match = raw.match(/^(\d{4})(\d{2})\d{2}(?:\.0+)?$/);
	if (match) {
		const monthIndex = Number(match[2]) - 1;
		if (monthIndex >= 0 && monthIndex <= 11) {
			return new Date(2000, monthIndex, 1).toLocaleDateString('en-US', { month: 'long' });
		}
	}
	return fallbackDate ? fallbackDate.toLocaleDateString('en-US', { month: 'long' }) : '';
};

// Original nice colors - use these first for better visual appearance
// Filter out reserved colors
const originalColors = ['#B23A26', '#D9A441', '#3e5e4d', '#4a3b2a', '#5e8c61', '#e87a3d', '#a7c7d9', '#8b4513'].filter(
	(color) => !reservedColors.includes(color.toLowerCase()),
);

// Calculate relative luminance for contrast checking (for white text visibility)
const getLuminance = (r: number, g: number, b: number): number => {
	const [rs, gs, bs] = [r, g, b].map((val) => {
		val = val / 255;
		return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
	});
	return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
};

// Check if white text will be visible (contrast ratio >= 3:1 for large text)
const hasGoodContrast = (r: number, g: number, b: number): boolean => {
	const luminance = getLuminance(r, g, b);
	// White luminance is 1.0, so contrast ratio = (1.0 + 0.05) / (luminance + 0.05)
	const contrast = (1.0 + 0.05) / (luminance + 0.05);
	return contrast >= 3.0; // WCAG AA standard for large text
};

// SKU color generation - uses original nice colors first, then generates random colors
// Guarantees no two SKUs will have the same color by tracking assigned colors
// Ensures white text is visible on all colors
export const getSKUColor = (sku: string): string => {
	// Return cached color if already assigned
	if (colorCache.has(sku)) {
		return colorCache.get(sku)!;
	}

	// Generate a hash from the SKU string
	let hash = 0;
	for (let i = 0; i < sku.length; i++) {
		hash = sku.charCodeAt(i) + ((hash << 5) - hash);
		hash = hash | 0; // Convert to 32-bit integer
	}

	const assignedColors = new Set(colorCache.values());
	// Also add reserved colors to the exclusion set
	reservedColors.forEach((color) => assignedColors.add(color.toLowerCase()));

	// First, try to use original colors
	const originalColorIndex = Math.abs(hash) % originalColors.length;
	let colorIndex = originalColorIndex;
	let attempts = 0;

	// Try original colors first
	while (attempts < originalColors.length) {
		const candidateColor = originalColors[colorIndex];
		if (!assignedColors.has(candidateColor)) {
			colorCache.set(sku, candidateColor);
			return candidateColor;
		}
		colorIndex = (colorIndex + 1) % originalColors.length;
		attempts++;
	}

	// If all original colors are used, generate random colors with good contrast
	// Convert HSL to RGB
	const hslToRgb = (h: number, s: number, l: number): [number, number, number] => {
		h /= 360;
		s /= 100;
		l /= 100;

		let r, g, b;

		if (s === 0) {
			r = g = b = l; // achromatic
		} else {
			const hue2rgb = (p: number, q: number, t: number) => {
				if (t < 0) t += 1;
				if (t > 1) t -= 1;
				if (t < 1 / 6) return p + (q - p) * 6 * t;
				if (t < 1 / 2) return q;
				if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
				return p;
			};

			const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
			const p = 2 * l - q;

			r = hue2rgb(p, q, h + 1 / 3);
			g = hue2rgb(p, q, h);
			b = hue2rgb(p, q, h - 1 / 3);
		}

		return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
	};

	// Convert RGB to hex - ensure value is clamped and positive
	const toHex = (n: number) => {
		// Clamp value between 0-255 to prevent negative or out-of-range values
		const clamped = Math.max(0, Math.min(255, Math.round(n)));
		const hex = clamped.toString(16);
		return hex.length === 1 ? '0' + hex : hex;
	};

	// Generate random colors with darker lightness to ensure white text visibility
	let combinedHash = Math.abs(hash);
	let color: string | null = null;
	let generationAttempts = 0;
	const maxGenerationAttempts = 1000;

	do {
		// Use darker colors (lightness 25-45%) to ensure white text is visible
		const h = combinedHash % 360; // Hue: 0-360 degrees
		const s = 60 + ((combinedHash >> 8) % 30); // Saturation: 60-90% (vibrant)
		const l = 25 + ((combinedHash >> 16) % 20); // Lightness: 25-45% (darker for contrast)

		const [r, g, b] = hslToRgb(h, s, l);

		// Ensure RGB values are valid (0-255)
		const validR = Math.max(0, Math.min(255, Math.round(r)));
		const validG = Math.max(0, Math.min(255, Math.round(g)));
		const validB = Math.max(0, Math.min(255, Math.round(b)));

		// Verify contrast for white text
		if (hasGoodContrast(validR, validG, validB)) {
			const candidateColor = `#${toHex(validR)}${toHex(validG)}${toHex(validB)}`;

			// Check if color is too close to reserved colors (gray or purple)
			const isReservedColor = reservedColors.some((reserved) => {
				const reservedLower = reserved.toLowerCase();
				// Check if it's exactly the reserved color
				if (candidateColor.toLowerCase() === reservedLower) return true;
				// Check if it's too close to gray (#808080) - within 20 RGB units
				if (reservedLower === '#808080') {
					const grayR = 128,
						grayG = 128,
						grayB = 128;
					const distance = Math.sqrt(
						Math.pow(validR - grayR, 2) + Math.pow(validG - grayG, 2) + Math.pow(validB - grayB, 2),
					);
					if (distance < 30) return true; // Too close to gray
				}
				// Check if it's too close to purple (#9b59b6) - within 30 RGB units
				if (reservedLower === '#9b59b6') {
					const purpleR = 155,
						purpleG = 89,
						purpleB = 182;
					const distance = Math.sqrt(
						Math.pow(validR - purpleR, 2) + Math.pow(validG - purpleG, 2) + Math.pow(validB - purpleB, 2),
					);
					if (distance < 40) return true; // Too close to purple
				}
				return false;
			});

			// If collision detected or too close to reserved color, modify hash and try again
			if (!assignedColors.has(candidateColor) && !isReservedColor) {
				color = candidateColor;
				break;
			}
		}

		combinedHash = (combinedHash * 31 + generationAttempts) | 0; // Modify hash
		generationAttempts++;
	} while (generationAttempts < maxGenerationAttempts);

	// Fallback: if we couldn't generate a good color, use a darker version
	// Make sure it's not gray or purple
	if (!color) {
		let fallbackAttempts = 0;
		const maxFallbackAttempts = 100;

		while (fallbackAttempts < maxFallbackAttempts) {
			// Generate a safe dark color with guaranteed contrast
			// Skip gray/purple hues: gray is around 0° (achromatic), purple is around 270°
			// Avoid hue ranges: 0-30° (grayish), 260-280° (purple range)
			let h = (Math.abs(hash) + fallbackAttempts * 50) % 360;
			// Skip gray and purple hue ranges
			if ((h >= 0 && h <= 30) || (h >= 260 && h <= 280)) {
				h = (h + 50) % 360; // Shift to a different hue
			}

			const [r, g, b] = hslToRgb(h, 70, 35); // Dark, saturated color
			const validR = Math.max(0, Math.min(255, Math.round(r)));
			const validG = Math.max(0, Math.min(255, Math.round(g)));
			const validB = Math.max(0, Math.min(255, Math.round(b)));

			const fallbackColor = `#${toHex(validR)}${toHex(validG)}${toHex(validB)}`;

			// Check if it's too close to reserved colors
			const isReserved = reservedColors.some((reserved) => {
				const reservedLower = reserved.toLowerCase();
				if (fallbackColor.toLowerCase() === reservedLower) return true;
				if (reservedLower === '#808080') {
					const distance = Math.sqrt(
						Math.pow(validR - 128, 2) + Math.pow(validG - 128, 2) + Math.pow(validB - 128, 2),
					);
					if (distance < 30) return true;
				}
				if (reservedLower === '#9b59b6') {
					const distance = Math.sqrt(
						Math.pow(validR - 155, 2) + Math.pow(validG - 89, 2) + Math.pow(validB - 182, 2),
					);
					if (distance < 40) return true;
				}
				return false;
			});

			if (!isReserved && !assignedColors.has(fallbackColor)) {
				color = fallbackColor;
				break;
			}

			fallbackAttempts++;
		}

		// Ultimate fallback: use a safe blue color if all else fails
		if (!color) {
			color = '#1e40af'; // Dark blue - safe and distinct from gray/purple
		}
	}

	// Cache the color for this SKU
	colorCache.set(sku, color);

	return color;
};

// Type for prediction data item matching the exact CSV structure
export interface PredictionDataItem {
	mo: string;
	machine_id: string;
	set_id: string;
	seq: string;
	start_time: string;
	end_time: string;
	duration_minutes: string;
	sku: string;
	style: string;
	color: string;
	size: string;
	ordered_qty: string;
	program: string;
	location: string;
	config_id: string;
	event_status: string;
	event_type: string;
	duration_minutes_total: string;
	day_of_week: string;
	product_family: string;
	// Optional fields for backward compatibility with old format
	MO_Proposal?: string;
	mo_proposal?: string;
	Item?: string;
	item?: string;
	Quantity?: string | number;
	quantity?: string | number;
	time_hours?: string | number;
	'Machine Config'?: string;
	machine_config?: string;
	priority?: string | number;
	status?: string;
	START_TIME?: string;
	END_TIME?: string;
	eventType?: string;
}

export const transformPredictionData = (
	predictionData: PredictionDataItem[] | Record<string, string>[],
): { machines: Machine[]; scheduledMOs: ScheduledMO[]; queueMOs: QueueMO[] } => {
	// Create machines map from prediction data
	const machinesMap = new Map<string, Machine>();
	const scheduledMOs: ScheduledMO[] = [];
	const queueMOs: QueueMO[] = [];

	// Track MO IDs to ensure uniqueness - use Set for O(1) lookups
	const moIdCounter = new Map<string, number>();
	const allExistingIds = new Set<string>();

	predictionData.forEach((item: PredictionDataItem | Record<string, string>, index: number) => {
		// Extract field values from exact CSV structure
		const machineId = item.machine_id || 'UNKNOWN';
		// Try to get mo from new format first, then fall back to MO_Proposal (old format)
		const moValue = item.mo;
		const moProposal = item.MO_Proposal || item.mo_proposal || item.mo;
		// Check for sku field first (CSV format), then fall back to Item (old format)
		const itemSku = item.sku || item.Item || item.item || '';
		// Check for ordered_qty first (CSV format), then fall back to Quantity (old format)
		const quantity = Number(item.ordered_qty || item.Quantity || item.quantity || 120);
		const style = item.style || '';
		const size = item.size || '';
		const color = item.color || '';
		// Check for duration_minutes first (CSV format), then fall back to time_hours (old format)
		const durationMinutes = Number(item.duration_minutes || 0);
		const timeHours = durationMinutes ? durationMinutes / 60 : Number(item.time_hours || 0);
		const location = item.location || 'Northfield';
		// Check for config_id first (CSV format), then fall back to Machine Config (old format)
		const machineConfig = item.config_id || item['Machine Config'] || item.machine_config || 'M07';
		const machineSet = (item as Record<string, any>).set || item.set_id || '';
		const priority = Number(item.priority || 1);
		const startTime = item.start_time || item.START_TIME;
		const endTime = item.end_time || item.END_TIME;
		const eventType = item.event_type || item.eventType || '';
		const printed = parsePrintedFlag(
			(item as Record<string, unknown>).printed ??
				(item as Record<string, unknown>).is_printed ??
				(item as Record<string, unknown>).printed_flag,
		);
		// Extract schedule_logic with proper type handling
		const scheduleLogic =
			(item as Record<string, any>).schedule_logic ||
			(item as Record<string, any>).scheduleLogic ||
			(item as Record<string, any>)['schedule_logic'] ||
			'';
		const rawCompletedPairs = (item as Record<string, any>).completed_pairs;
		const completedPairs =
			rawCompletedPairs !== undefined && rawCompletedPairs !== '' && rawCompletedPairs !== null
				? Number(rawCompletedPairs)
				: undefined;

		// Create or update machine
		const finalMachineId = machineId || 'UNKNOWN';
		// Extract just the config part (e.g., "NFLD_M07" -> "M07") for machine.config
		// But preserve full machineConfig in originalConfigId
		const machineConfigPart = machineConfig.includes('_')
			? machineConfig.split('_').pop() || 'M07'
			: machineConfig || 'M07';

		if (!machinesMap.has(finalMachineId)) {
			machinesMap.set(finalMachineId, {
				id: finalMachineId,
				name: `Machine ${finalMachineId}`,
				facility: location,
				set: String(machineSet || ''),
				config: machineConfigPart, // Store just the config part (e.g., "M07")
				status: 'running',
				locked: false,
			});
		}

		// Parse dates - optimize date parsing
		let startDate: Date | null = null;
		let endDate: Date | null = null;

		if (startTime) {
			// Optimize: only replace if space exists, use faster parsing
			const dateStr =
				typeof startTime === 'string' && startTime.includes(' ') ? startTime.replace(' ', 'T') : startTime;
			startDate = new Date(dateStr);
		}
		if (endTime) {
			const dateStr = typeof endTime === 'string' && endTime.includes(' ') ? endTime.replace(' ', 'T') : endTime;
			endDate = new Date(dateStr);
		}

		// Store original values to preserve them when saving
		// Prefer mo field (new format) over MO_Proposal (old format)
		const originalMo = moValue ? String(moValue) : moProposal ? String(moProposal) : String(index + 1);
		// Use actual SKU value from data
		const originalSku = itemSku;
		// Get program field from CSV; strip trailing decimal (e.g. "142726.0" → "142726")
		const originalProgram = String(item.program || '').trim().replace(/\.0+$/, '');
		const originalConfigId = machineConfig; // Preserve full config_id
		// Get seq field from CSV
		const originalSeq = Number(item.seq) || index + 1;
		// Get duration_minutes_total field from CSV
		const durationMinutesTotal = Number(item.duration_minutes_total) || (timeHours ? timeHours * 60 : 0);

		// Create MO ID - ensure uniqueness even if MO_Proposal is the same
		// Use moValue if available (new format), otherwise use moProposal (old format)
		const moToUse = moValue || moProposal;
		let baseMoId: string;
		if (moToUse) {
			// If moToUse is already in MO format, use it; otherwise format it
			const moStr = String(moToUse);
			baseMoId = moStr.startsWith('MO') ? moStr : `MO${moStr.padStart(6, '0')}`;
		} else {
			baseMoId = `MO${String(index + 1).padStart(6, '0')}`;
		}

		// If this ID already exists, append a suffix to make it unique
		let moId = baseMoId;
		if (allExistingIds.has(baseMoId)) {
			if (moIdCounter.has(baseMoId)) {
				const count = (moIdCounter.get(baseMoId) || 0) + 1;
				moIdCounter.set(baseMoId, count);
				moId = `${baseMoId}-${count}`;
			} else {
				moIdCounter.set(baseMoId, 1);
				moId = `${baseMoId}-1`;
			}
		}

		// Ensure final uniqueness
		let finalMoId = moId;
		let suffix = 1;
		while (allExistingIds.has(finalMoId)) {
			finalMoId = `${baseMoId}-${suffix}`;
			suffix++;
		}
		moId = finalMoId;
		allExistingIds.add(moId);

		// Determine if scheduled or queued based on status and dates

		if (startDate && endDate && !isNaN(startDate.getTime()) && !isNaN(endDate.getTime())) {
			// Scheduled MO
			const duration = timeHours || (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);
			// Use actual SKU value from data, don't generate fallback
			const sku = itemSku || '';
			const { color: blockColor } = getEventTypeColorAndLabel(eventType, sku || `${style}-${color}-${size}`);

			// durationMinutesTotal already extracted above

			scheduledMOs.push({
				id: moId,
				machineId: finalMachineId,
				sku: sku,
				style: style || '',
				color: String(color || ''),
				size: String(size || ''),
				quantity: quantity,
				priority: priority,
				startTime: startDate,
				endTime: endDate,
				duration: duration,
				locked: false,
				blockColor: blockColor,
				event_type: eventType,
				schedule_logic: scheduleLogic, // Store schedule_logic
				originalMo: originalMo, // Preserve original mo value
				originalSeq: originalSeq, // Preserve original seq value
				originalSku: originalSku, // Preserve original SKU
				originalProgram: originalProgram, // Preserve original program
				originalConfigId: originalConfigId, // Preserve full config_id
				durationMinutesTotal: durationMinutesTotal, // Preserve total duration
				originalCsvRow: item as Record<string, any>, // Store entire original CSV row to preserve all columns
				printed,
				completedPairs,
			});
		} else {
			// Queue MO
			const estimatedDuration = timeHours || 12; // Default 12 hours if not provided
			const dueDate = endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // Default 7 days from now

			queueMOs.push({
				id: moId,
				sku: itemSku || '', // Use actual SKU value from data, don't generate fallback
				style: style || '',
				color: String(color || ''),
				size: String(size || ''),
				quantity: quantity,
				priority: priority,
				dueDate: dueDate,
				estimatedDuration: estimatedDuration,
				machineConfig: machineConfig,
				location: location,
			});
		}
	});

	// Convert machines map to array
	const machines = Array.from(machinesMap.values());

	return { machines, scheduledMOs, queueMOs };
};

// Transform unscheduled MOs CSV data to QueueMO format
// CSV columns: legacy_id,mo,sku,product_family,style,color,size,run_time,ordered_qty,program,location,config_id,priority
export const transformUnscheduledMos = (csvData: any[]): QueueMO[] => {
	const queueMOs: QueueMO[] = [];
	const allExistingIds = new Set<string>();

	csvData.forEach((item: any, index: number) => {
		// Extract field values (handle both uppercase and lowercase)
		const mo = item.mo || item['mo'] || item['MO'];
		const legacyId =
			item.legacy_id || item['legacy_id'] || item['Legacy ID'] || item['legacyId'] || item['LegacyId'] || '';
		const sku = item.sku || item['sku'] || item['SKU'];
		const productFamily =
			item.product_family || item['product_family'] || item['Product Family'] || item['productFamily'] || '';
		const style = item.style || item['style'] || item['Style'];
		const color = item.color || item['color'] || item['Color'];
		const size = item.size || item['size'] || item['Size'];
		const runTime = item.run_time || item['run_time'] || item['Run Time'] || item['runTime'] || 0;
		const orderedQty = item.ordered_qty || item['ordered_qty'] || item['Ordered Qty'] || item['orderedQty'] || 0;
		const program = item.program || item['program'] || item['Program'] || '';
		const location = item.location || item['location'] || item['Location'] || 'Northfield';
		const configId = item.config_id || item['config_id'] || item['Config ID'] || item['configId'] || 'M07';
		const priority = item.priority || item['priority'] || item['Priority'] || 1;

		// Store original values to preserve them when saving
		const originalMo = mo ? String(mo).trim() : '';
		const originalProductFamily = String(productFamily || '').trim();
		const originalProgram = String(program || '').trim().replace(/\.0+$/, '');
		const originalRunTime = runTime ? Number(runTime) : 0;
		const originalLegacyId = legacyId ? String(legacyId).trim() : '';

		// Create MO ID from mo field
		let moId: string;
		if (mo) {
			moId = `MO${String(mo).padStart(6, '0')}`;
		} else {
			moId = `MO${String(index + 1).padStart(6, '0')}`;
		}

		// Ensure uniqueness
		let finalMoId = moId;
		let suffix = 1;
		while (allExistingIds.has(finalMoId)) {
			finalMoId = `${moId}-${suffix}`;
			suffix++;
		}
		moId = finalMoId;
		allExistingIds.add(moId);

		// Convert run_time to hours (assuming it's in minutes)
		const estimatedDuration = runTime ? Number(runTime) / 60 : 12; // Convert minutes to hours, default 12 hours

		// Parse quantity
		const quantity = orderedQty ? Number(orderedQty) : 0;

		// Parse priority
		const priorityNum = priority ? Number(priority) : 1;

		// Default due date to 7 days from now
		const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

		queueMOs.push({
			id: moId,
			sku: sku || `${style || ''}-${color || ''}-${size || ''}`,
			legacyId: legacyId ? String(legacyId).trim() : undefined,
			style: String(style || ''),
			color: String(color || '').trim(),
			size: String(size || ''),
			quantity: quantity,
			priority: priorityNum,
			dueDate: dueDate,
			estimatedDuration: estimatedDuration,
			machineConfig: String(configId || 'M07'),
			location: String(location || 'Northfield'),
			originalMo: originalMo,
			originalProductFamily: originalProductFamily,
			originalProgram: originalProgram,
			originalRunTime: originalRunTime,
			originalLegacyId: originalLegacyId,
			originalCsvRow: item, // Store entire original CSV row to preserve all columns
		});
	});

	return queueMOs;
};

// Merge new month's schedule data with existing schedule, handling overlaps
export const mergeScheduleData = (
	existingMOs: ScheduledMO[],
	newMonthData: any[],
	existingMachines: Machine[],
): { mergedMOs: ScheduledMO[]; newMachines: Machine[]; duplicateCount: number } => {
	// Transform new month data to ScheduledMO format
	const transformedNewData = transformPredictionData(newMonthData);
	const newMOs = transformedNewData.scheduledMOs;
	const newMachines = transformedNewData.machines;

	// Create a map of existing machines by ID
	const existingMachineMap = new Map<string, Machine>();
	existingMachines.forEach((machine) => {
		existingMachineMap.set(machine.id, machine);
	});

	// Identify duplicates by MO ID only
	// Keep new data and remove existing duplicates
	const duplicateIds = new Set<string>();
	const newMOIds = new Set(newMOs.map((mo) => mo.id));

	// Find which existing MOs have duplicate IDs in new data
	existingMOs.forEach((mo) => {
		if (newMOIds.has(mo.id)) {
			duplicateIds.add(mo.id);
		}
	});

	// Filter out existing MOs that have duplicate IDs (keep new ones instead)
	const existingMOsWithoutDuplicates = existingMOs.filter((mo) => !duplicateIds.has(mo.id));

	// All new MOs are kept (they replace the existing duplicates)
	const uniqueNewMOs = newMOs;

	// Group MOs by machine for overlap detection (use existing MOs without duplicates)
	const moByMachine = new Map<string, ScheduledMO[]>();
	existingMOsWithoutDuplicates.forEach((mo) => {
		if (!moByMachine.has(mo.machineId)) {
			moByMachine.set(mo.machineId, []);
		}
		moByMachine.get(mo.machineId)!.push(mo);
	});

	// Process new MOs and handle overlaps
	// Sort new MOs by start time to process them in chronological order
	const sortedNewMOs = [...uniqueNewMOs].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
	const processedNewMOs: ScheduledMO[] = [];

	sortedNewMOs.forEach((newMO) => {
		const machineMOs = moByMachine.get(newMO.machineId) || [];

		// Check for time overlaps on the same machine (against both existing and already processed new MOs)
		const hasOverlap = machineMOs.some((existingMO) => {
			return (
				(newMO.startTime >= existingMO.startTime && newMO.startTime < existingMO.endTime) ||
				(newMO.endTime > existingMO.startTime && newMO.endTime <= existingMO.endTime) ||
				(newMO.startTime <= existingMO.startTime && newMO.endTime >= existingMO.endTime)
			);
		});

		if (hasOverlap) {
			// Find the latest end time for this machine
			const latestEndTime =
				machineMOs.length > 0
					? new Date(Math.max(...machineMOs.map((mo) => mo.endTime.getTime())))
					: newMO.startTime;

			// Shift the new MO to start after the latest existing MO
			const duration = newMO.endTime.getTime() - newMO.startTime.getTime();
			const shiftedStartTime = new Date(latestEndTime.getTime() + 30 * 60 * 1000); // 30 min gap
			const shiftedEndTime = new Date(shiftedStartTime.getTime() + duration);

			const shiftedMO: ScheduledMO = {
				...newMO,
				startTime: shiftedStartTime,
				endTime: shiftedEndTime,
			};

			processedNewMOs.push(shiftedMO);

			// Update the machine's MO list for next overlap checks
			machineMOs.push(shiftedMO);
		} else {
			// No overlap, add as-is
			processedNewMOs.push(newMO);
			machineMOs.push(newMO);
		}

		// Update the map
		moByMachine.set(newMO.machineId, machineMOs);
	});

	// Merge existing MOs (without duplicates) and new MOs
	const mergedMOs = [...existingMOsWithoutDuplicates, ...processedNewMOs];

	// Find machines that don't exist yet
	const machinesToAdd = newMachines.filter((machine) => !existingMachineMap.has(machine.id));

	return {
		mergedMOs,
		newMachines: machinesToAdd,
		duplicateCount: duplicateIds.size,
	};
};

export const getPriorityColor = (priority: number): string => {
	const priorityColors: Record<number, string> = {
		1: '#EF4444',
		2: '#F59E0B',
		3: '#EAB308',
		4: '#10B981',
		5: '#6B7280',
	};
	return priorityColors[priority] || priorityColors[5];
};

export const getPriorityLabel = (priority: number): string => {
	const labels: Record<number, string> = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low', 5: 'Normal' };
	return labels[priority] || 'Normal';
};

// Get color and label based on event_type
export const getEventTypeColorAndLabel = (
	event_type: string | undefined,
	sku: string,
): { color: string; label: string | null } => {
	if (!event_type) {
		// If no event_type, use SKU color and no special label
		return { color: getSKUColor(sku), label: null };
	}

	switch (event_type.toLowerCase()) {
		case 'downtime':
			return { color: '#808080', label: null }; // Gray
		case 'changeover_size':
			return { color: CHANGEOVER_COLORS.size, label: 'CS' };
		case 'changeover_color':
			return { color: CHANGEOVER_COLORS.color, label: 'CC' };
		case 'changeover_style':
			return { color: CHANGEOVER_COLORS.style, label: 'CST' };
		case 'run':
			// Use currently implemented functionality (SKU color)
			return { color: getSKUColor(sku), label: null };
		default:
			// Default to SKU color for unknown event types
			return { color: getSKUColor(sku), label: null };
	}
};

// Get border color based on event_type (overrides priority color for downtime and changeovers)
export const getBorderColor = (event_type: string | undefined, priority: number): string => {
	if (!event_type) {
		// Use priority color for normal events
		return getPriorityColor(priority);
	}

	switch (event_type.toLowerCase()) {
		case 'downtime':
			return '#000000'; // Black for downtime
		case 'changeover_size':
		case 'changeover_color':
		case 'changeover_style':
			return '#000000'; // Black for changeovers
		case 'run':
		default:
			// Use priority color for run events and unknown types
			return getPriorityColor(priority);
	}
};

// Check if an MO is downtime or changeover
export const isDowntimeOrChangeover = (event_type: string | undefined): boolean => {
	if (!event_type) return false;
	const lowerType = event_type.toLowerCase();
	return (
		lowerType === 'downtime' ||
		lowerType === 'changeover_size' ||
		lowerType === 'changeover_color' ||
		lowerType === 'changeover_style'
	);
};

// Check if an MO is a changeover (excluding downtime)
export const isChangeover = (event_type: string | undefined): boolean => {
	if (!event_type) return false;
	const lowerType = event_type.toLowerCase();
	return lowerType === 'changeover_size' || lowerType === 'changeover_color' || lowerType === 'changeover_style';
};

// Calculate changeover statistics from scheduledMOs
export const calculateChangeoverStats = (
	scheduledMOs: ScheduledMO[],
	machines: Machine[],
): {
	perDay: number;
	perMonth: number;
	byLocation: Record<string, number>;
	byDay: Record<string, number>;
	byStyle: Record<string, number>;
} => {
	const changeoverMOs = scheduledMOs.filter((mo) => isChangeover(mo.event_type));

	if (changeoverMOs.length === 0) {
		return {
			perDay: 0,
			perMonth: 0,
			byLocation: {},
			byDay: {},
			byStyle: {},
		};
	}

	// Create a map of machineId to location
	const machineLocationMap = new Map<string, string>();
	machines.forEach((machine) => {
		machineLocationMap.set(machine.id, machine.facility);
	});

	// Calculate by location
	const byLocation: Record<string, number> = {};
	changeoverMOs.forEach((mo) => {
		const location = machineLocationMap.get(mo.machineId) || 'Unknown';
		byLocation[location] = (byLocation[location] || 0) + 1;
	});

	// Calculate by day
	const byDay: Record<string, number> = {};
	changeoverMOs.forEach((mo) => {
		const dayKey = mo.startTime.toISOString().split('T')[0]; // YYYY-MM-DD format
		byDay[dayKey] = (byDay[dayKey] || 0) + 1;
	});

	// Calculate by style
	const byStyle: Record<string, number> = {};
	changeoverMOs.forEach((mo) => {
		const style = mo.style || 'Unknown';
		byStyle[style] = (byStyle[style] || 0) + 1;
	});

	// Calculate per day (average)
	const uniqueDays = new Set(changeoverMOs.map((mo) => mo.startTime.toISOString().split('T')[0]));
	const perDay = uniqueDays.size > 0 ? changeoverMOs.length / uniqueDays.size : 0;

	// Calculate per month (average)
	const monthGroups = new Map<string, number>();
	changeoverMOs.forEach((mo) => {
		const monthKey = `${mo.startTime.getFullYear()}-${String(mo.startTime.getMonth() + 1).padStart(2, '0')}`;
		monthGroups.set(monthKey, (monthGroups.get(monthKey) || 0) + 1);
	});
	const perMonth = monthGroups.size > 0 ? changeoverMOs.length / monthGroups.size : 0;

	return {
		perDay: Math.round(perDay * 100) / 100, // Round to 2 decimal places
		perMonth: Math.round(perMonth * 100) / 100,
		byLocation,
		byDay,
		byStyle,
	};
};

// CSV row type matching the actual data format
// Column order: mo, machine_id, set_id, seq, start_time, end_time, duration_minutes, sku, style, color, size, ordered_qty, program, location, config_id, event_status, event_type, duration_minutes_total, day_of_week, product_family
export interface ScheduleCSVRow {
	mo: string | number;
	machine_id: string;
	set_id: string;
	seq: string | number;
	start_time: string;
	end_time: string;
	duration_minutes: string | number;
	sku: string;
	style: string;
	color: string;
	size: string;
	ordered_qty: string | number;
	program: string;
	location: string;
	config_id: string;
	event_status: string;
	event_type: string;
	duration_minutes_total: string | number;
	day_of_week: string;
	product_family: string;
	completed_pairs?: string | number; // Added by Fuge's machine-sync backend; optional until available
}

/**
 * Convert CSV data format to ScheduledMO[] format
 * @param csvData - Array of CSV rows with columns: mo, machine_id, set_id, seq, start_time, end_time, duration_minutes, sku, style, color, size, ordered_qty, program, location, config_id, event_status, event_type, duration_minutes_total, day_of_week, product_family
 * @param machines - Array of machines to create/update machine data
 * @returns Array of ScheduledMO objects
 */
export const csvDataToScheduledMOs = (
	csvData: ScheduleCSVRow[],
	machines: Machine[],
): { scheduledMOs: ScheduledMO[]; machines: Machine[] } => {
	const scheduledMOs: ScheduledMO[] = [];
	const machinesMap = new Map<string, Machine>();

	// Initialize machines map from existing machines
	machines.forEach((machine) => {
		machinesMap.set(machine.id, machine);
	});

	csvData.forEach((row, index) => {
		// Extract and normalize values
		const mo = row.mo ? String(row.mo).trim() : '';
		const machineId = String(row.machine_id || '').trim();
		const sku = String(row.sku || '').trim();
		const style = String(row.style || '').trim();
		const color = String(row.color || '').trim();
		const size = String(row.size || '').trim();
		const orderedQty = Number(row.ordered_qty) || 0;
		const durationMinutes = Number(row.duration_minutes) || 0;
		const durationHours = durationMinutes / 60; // Convert minutes to hours
		const location = String(row.location || '').trim();
		const configId = String(row.config_id || '').trim();
		const machineSet = String((row as Record<string, any>).set || row.set_id || '').trim();
		const eventStatus = String(row.event_status || 'scheduled').trim();
		const eventType = String(row.event_type || '').trim();
		const program = String(row.program || '').trim().replace(/\.0+$/, '');
		const seq = Number(row.seq) || index + 1;
		const rawCp = row.completed_pairs;
		const completedPairs =
			rawCp !== undefined && rawCp !== '' && rawCp !== null ? Number(rawCp) : undefined;

		// Store original values to preserve them when saving
		const originalMo = mo || String(index + 1);
		const originalSeq = seq;
		const originalSku = sku;
		const originalProgram = program;
		const originalConfigId = configId;
		// Preserve duration_minutes_total directly from CSV (not calculated)
		const durationMinutesTotal = Number(row.duration_minutes_total) || durationMinutes;

		// Create MO ID from mo field (mo is just a number like 3394839)
		let moId: string;
		if (mo) {
			// If mo is already in MO000123 format, use it; otherwise format it
			moId = mo.startsWith('MO') ? mo : `MO${String(mo).padStart(6, '0')}`;
		} else {
			moId = `MO${String(index + 1).padStart(6, '0')}`;
		}

		// Parse dates - actual format is "2025-11-20 00:48:00" (space-separated)
		let startTime: Date;
		let endTime: Date;
		try {
			const startTimeStr = String(row.start_time || '').trim();
			const endTimeStr = String(row.end_time || '').trim();
			// Convert space-separated format to ISO for Date parsing
			startTime = new Date(startTimeStr.includes(' ') ? startTimeStr.replace(' ', 'T') : startTimeStr);
			endTime = new Date(endTimeStr.includes(' ') ? endTimeStr.replace(' ', 'T') : endTimeStr);

			// Validate dates
			if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
				console.warn(`Invalid dates for MO ${moId}, skipping`);
				return;
			}
		} catch (error) {
			console.warn(`Error parsing dates for MO ${moId}:`, error);
			return;
		}

		// Create or update machine
		// Extract just the config part (e.g., "NFLD_M07" -> "M07") for machine.config
		// But preserve full configId in originalConfigId
		const machineConfigPart = configId.includes('_') ? configId.split('_').pop() || 'M07' : configId || 'M07';

		if (machineId && !machinesMap.has(machineId)) {
			const machine: Machine = {
				id: machineId,
				name: `Machine ${machineId}`,
				facility: location || 'Unknown',
				set: machineSet,
				config: machineConfigPart, // Store just the config part (e.g., "M07")
				status: 'running',
				locked: false,
			};
			machinesMap.set(machineId, machine);
		} else if (machineId && machinesMap.has(machineId)) {
			// Update existing machine with location and config if not set
			const existingMachine = machinesMap.get(machineId)!;
			if (!existingMachine.facility && location) {
				existingMachine.facility = location;
			}
			if (!existingMachine.config && machineConfigPart) {
				existingMachine.config = machineConfigPart;
			}
		}

		// Determine if locked based on event_status
		const isLocked = eventStatus.toLowerCase() === 'locked';

		// Get block color (using existing utility)
		const { color: blockColor } = getEventTypeColorAndLabel(eventType, sku);

		// Default priority to 1 (not in actual CSV format)
		const priority = 1;

		// Create ScheduledMO
		scheduledMOs.push({
			id: moId,
			machineId: machineId || 'UNKNOWN',
			sku: sku || `${style}-${color}-${size}`,
			style: style,
			color: color,
			size: size,
			quantity: orderedQty,
			priority: priority,
			startTime: startTime,
			endTime: endTime,
			duration: durationHours || (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60),
			locked: isLocked,
			blockColor: blockColor,
			event_type: eventType || undefined,
			originalMo: originalMo, // Preserve original mo value
			originalSeq: originalSeq, // Preserve original seq value
			originalSku: originalSku, // Preserve original SKU
			originalProgram: originalProgram, // Preserve original program
			originalConfigId: originalConfigId, // Preserve full config_id
			durationMinutesTotal: durationMinutesTotal, // Preserve total duration for the MO
			completedPairs,
		});
	});

	// Convert machines map to array
	const updatedMachines = Array.from(machinesMap.values());

	return { scheduledMOs, machines: updatedMachines };
};

/**
 * Convert ScheduledMO[] to CSV data format matching actual data structure
 * @param scheduledMOs - Array of ScheduledMO objects
 * @param machines - Array of machines to get location and config_id
 * @returns Array of CSV rows with columns: mo, machine_id, set_id, seq, start_time, end_time, duration_minutes, sku, style, color, size, ordered_qty, program, location, config_id, event_status, event_type, duration_minutes_total, day_of_week, product_family
 */
export const scheduledMOsToCsvData = (scheduledMOs: ScheduledMO[], machines: Machine[]): ScheduleCSVRow[] => {
	// Create machine lookup map for quick access
	const machineMap = new Map<string, Machine>();
	machines.forEach((machine) => {
		machineMap.set(machine.id, machine);
	});

	// Helper function to get day of week
	const getDayOfWeek = (date: Date): string => {
		const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
		return days[date.getDay()];
	};

	// Helper function to extract MO number from MO ID (e.g., "MO000123" -> "123" or "3394839" -> "3394839")
	const extractMoNumber = (moId: string): string => {
		const match = moId.match(/\d+/);
		return match ? match[0] : moId;
	};

	// Helper function to format date as "YYYY-MM-DD HH:mm:ss" (space-separated, not ISO)
	const formatDateTime = (date: Date): string => {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		const hours = String(date.getHours()).padStart(2, '0');
		const minutes = String(date.getMinutes()).padStart(2, '0');
		const seconds = String(date.getSeconds()).padStart(2, '0');
		return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
	};

	// Helper function to extract set_id from machine ID (e.g., "A005" -> "A0")
	const getSetId = (machineId: string): string => {
		const match = machineId.match(/^([A-Z])(\d+)/);
		if (match) {
			return `${match[1]}0`; // A005 -> A0
		}
		return '';
	};

	return scheduledMOs.map((mo, index) => {
		const machine = machineMap.get(mo.machineId);
		const durationMinutes = Math.round(mo.duration * 60); // Convert hours to minutes

		// Use original values if available, otherwise use current values
		const moNumber = mo.originalMo || extractMoNumber(mo.id);
		const seq = mo.originalSeq !== undefined ? mo.originalSeq : index + 1;
		const sku = mo.originalSku || mo.sku || '';
		const program = mo.originalProgram || '';
		const configId = mo.originalConfigId || machine?.config || '';
		const durationMinutesTotal = mo.durationMinutesTotal || durationMinutes;

		// Start with original CSV row if available to preserve all columns (including batch, ordered_qty, etc.)
		const csvRow: Record<string, any> = mo.originalCsvRow ? { ...mo.originalCsvRow } : {};

		// Update with current/modified values (these may have been changed)
		csvRow.mo = moNumber; // Use original mo value to preserve it (e.g., "3394839")
		csvRow.machine_id = mo.machineId;
		csvRow.set_id = getSetId(mo.machineId); // Extract from machine ID (e.g., "A005" -> "A0")
		csvRow.seq = seq; // Use original seq value
		csvRow.start_time = formatDateTime(mo.startTime); // Space-separated format, not ISO
		csvRow.end_time = formatDateTime(mo.endTime); // Space-separated format, not ISO
		csvRow.duration_minutes = durationMinutes;
		csvRow.sku = sku; // Use original SKU
		csvRow.style = mo.style || '';
		// Remove color and size columns as they no longer exist in the dataset
		delete csvRow.color;
		delete csvRow.Color;
		delete csvRow.size;
		delete csvRow.Size;
		csvRow.ordered_qty = mo.quantity; // Update ordered_qty from current quantity
		// Note: batch field is preserved from originalCsvRow via spread operator above
		csvRow.program = program; // Use original program value
		csvRow.location = machine?.facility || '';
		csvRow.config_id = configId; // Use original full config_id (e.g., "NFLD_M07")
		csvRow.event_status = mo.locked ? 'locked' : 'scheduled';
		csvRow.event_type = mo.event_type || '';
		csvRow.duration_minutes_total = durationMinutesTotal; // Use original total duration
		csvRow.day_of_week = getDayOfWeek(mo.startTime);
		csvRow.product_family = mo.style || ''; // Use style as product_family
		csvRow.schedule_logic = mo.schedule_logic || ''; // Include schedule_logic
		// Preserve completed_pairs read-only from machine sync (do not recalculate)
		if (mo.completedPairs !== undefined) {
			csvRow.completed_pairs = mo.completedPairs;
		}

		return csvRow as ScheduleCSVRow;
	});
};

/**
 * Convert QueueMO[] to CSV data format
 * CSV columns: legacy_id,mo,sku,product_family,style,color,size,run_time,ordered_qty,program,location,config_id,priority
 * Preserves all original columns from CSV
 * @param queueMOs - Array of QueueMO objects
 * @returns Array of CSV row objects
 */
export const queueMOsToCsvData = (queueMOs: QueueMO[]): Record<string, string | number>[] => {
	return queueMOs.map((mo) => {
		// Extract mo number from id (e.g., "MO3394839" -> "3394839")
		const extractMoNumber = (id: string): string => {
			const match = id.match(/^MO(\d+)/);
			if (match) {
				return match[1];
			}
			// If id doesn't match pattern, try to extract any number
			const numMatch = id.match(/(\d+)/);
			return numMatch ? numMatch[1] : '';
		};

		// Use original values if available, otherwise extract/calculate from current values
		const moNumber = mo.originalMo || extractMoNumber(mo.id);
		const sku = mo.sku || '';
		const productFamily = mo.originalProductFamily || mo.style || '';
		const runTime = mo.originalRunTime !== undefined ? mo.originalRunTime : Math.round(mo.estimatedDuration * 60); // Convert hours to minutes
		const program = mo.originalProgram || '';
		const legacyId = mo.originalLegacyId || mo.legacyId || '';

		// Start with original CSV row if available to preserve all columns (including batch, ordered_qty, etc.)
		const csvRow: Record<string, string | number> = mo.originalCsvRow ? { ...mo.originalCsvRow } : {};

		// Update with current values (these may have been modified)
		csvRow.legacy_id = legacyId;
		csvRow.mo = moNumber;
		csvRow.sku = sku;
		csvRow.product_family = productFamily;
		csvRow.style = mo.style || '';
		// Remove color and size columns as they no longer exist in the dataset
		delete csvRow.color;
		delete csvRow.Color;
		delete csvRow.size;
		delete csvRow.Size;
		csvRow.run_time = runTime;
		csvRow.ordered_qty = mo.quantity; // Update ordered_qty from current quantity
		// Note: batch field is preserved from originalCsvRow via spread operator above
		csvRow.program = program;
		csvRow.location = mo.location || '';
		csvRow.config_id = mo.machineConfig || '';
		csvRow.priority = mo.priority;

		return csvRow;
	});
};
