import React, { useEffect, useMemo, useState } from 'react';
import {
	Autocomplete,
	Box,
	Button,
	Stack,
	TextField,
	Typography,
	IconButton,
	Tooltip,
} from '@mui/material';
import { ArrowRight, Check, Clock, RefreshCcw, UserCheck, X } from 'lucide-react';
import { UpcomingChangeover, formatDateTime, formatNumber } from '../dashboardUtils';
import Pill from './Pill';
import { changeoverKindColors, colors, radii } from '../styles';
import { TechAssignment, useTechAssignments } from '../hooks/useTechAssignments';

interface Props {
	changeover: UpcomingChangeover;
	onClose?: () => void;
}

const KIND_LABEL: Record<UpcomingChangeover['kind'], string> = {
	size: 'Size change',
	color: 'Color change',
	style: 'Style change',
};

const SkuSide: React.FC<{
	tone: 'from' | 'to';
	sku: string | null;
	style: string | null;
	color: string | null;
	size: string | null;
	mo: string | null;
	timestamp?: string;
}> = ({ tone, sku, style, color, size, mo, timestamp }) => {
	const empty = !sku;
	return (
		<Box
			sx={{
				flex: 1,
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.md}px`,
				p: 1.75,
				bgcolor: tone === 'to' ? colors.bgDeep : colors.surface,
				minWidth: 0,
			}}
		>
			<Typography
				sx={{
					fontSize: '0.65rem',
					fontWeight: 700,
					color: colors.textFaint,
					textTransform: 'uppercase',
					letterSpacing: '0.1em',
					mb: 0.75,
				}}
			>
				{tone === 'from' ? 'From' : 'To'}
			</Typography>
			{empty ? (
				<Typography sx={{ fontSize: '0.85rem', color: colors.textSubtle, fontStyle: 'italic' }}>
					No prior run on this machine in window
				</Typography>
			) : (
				<Stack gap={0.5}>
					<Typography
						sx={{
							fontSize: '0.95rem',
							fontWeight: 700,
							color: colors.text,
							fontFamily: 'JetBrains Mono, monospace',
							letterSpacing: '-0.01em',
							wordBreak: 'break-all',
						}}
					>
						{sku}
					</Typography>
					<Stack direction='row' gap={0.5} flexWrap='wrap'>
						{style ? <Pill>{style}</Pill> : null}
						{color ? <Pill>{color}</Pill> : null}
						{size ? <Pill>{size}</Pill> : null}
					</Stack>
					{mo ? (
						<Typography sx={{ fontSize: '0.7rem', color: colors.textMuted, mt: 0.5 }}>
							MO {mo}
							{timestamp ? ` · ${timestamp}` : ''}
						</Typography>
					) : null}
				</Stack>
			)}
		</Box>
	);
};

const ChangeoverDetail: React.FC<Props> = ({ changeover, onClose }) => {
	const { get, set, clear, allTechnicians } = useTechAssignments();
	const stored: TechAssignment | undefined = get(changeover.id);

	const [technician, setTechnician] = useState(stored?.technician ?? '');
	const [notes, setNotes] = useState(stored?.notes ?? '');

	useEffect(() => {
		const s = get(changeover.id);
		setTechnician(s?.technician ?? '');
		setNotes(s?.notes ?? '');
	}, [changeover.id, get]);

	const dirty = useMemo(
		() => technician !== (stored?.technician ?? '') || notes !== (stored?.notes ?? ''),
		[technician, notes, stored?.technician, stored?.notes],
	);

	const onSave = () => {
		if (!technician.trim() && !notes.trim()) {
			clear(changeover.id);
		} else {
			set(changeover.id, { technician: technician.trim(), notes: notes.trim() });
		}
	};

	const onClear = () => {
		clear(changeover.id);
		setTechnician('');
		setNotes('');
	};

	const palette = changeoverKindColors[changeover.kind];

	return (
		<Box
			sx={{
				bgcolor: colors.surface,
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.lg}px`,
				p: 2.5,
				display: 'flex',
				flexDirection: 'column',
				gap: 2,
			}}
		>
			<Stack direction='row' alignItems='flex-start' justifyContent='space-between' gap={1}>
				<Stack gap={0.5}>
					<Stack direction='row' alignItems='center' gap={1}>
						<Pill color={palette}>
							<RefreshCcw size={11} strokeWidth={2.4} />
							{KIND_LABEL[changeover.kind]}
						</Pill>
						<Typography
							sx={{
								fontSize: '0.78rem',
								fontWeight: 600,
								color: colors.textMuted,
								fontFamily: 'JetBrains Mono, monospace',
							}}
						>
							{changeover.machine_id}
							{changeover.machineConfig ? ` · ${changeover.machineConfig}` : ''}
						</Typography>
					</Stack>
					<Typography
						sx={{
							fontSize: '1.1rem',
							fontWeight: 700,
							color: colors.text,
							letterSpacing: '-0.015em',
						}}
					>
						{formatDateTime(changeover.startDate)}
					</Typography>
					<Stack direction='row' gap={1} alignItems='center'>
						<Pill>
							<Clock size={11} strokeWidth={2.4} />
							{formatNumber(changeover.durationMinutes)} min
						</Pill>
						<Typography sx={{ fontSize: '0.72rem', color: colors.textSubtle }}>
							ends {formatDateTime(changeover.endDate)}
						</Typography>
					</Stack>
				</Stack>
				{onClose ? (
					<Tooltip title='Close detail panel' arrow>
						<IconButton size='small' onClick={onClose} sx={{ color: colors.textSubtle }}>
							<X size={16} />
						</IconButton>
					</Tooltip>
				) : null}
			</Stack>

			<Box>
				<Typography
					sx={{
						fontSize: '0.7rem',
						fontWeight: 600,
						color: colors.textFaint,
						textTransform: 'uppercase',
						letterSpacing: '0.08em',
						mb: 1,
					}}
				>
					Transition
				</Typography>
				<Stack
					direction={{ xs: 'column', sm: 'row' }}
					gap={1}
					alignItems={{ xs: 'stretch', sm: 'center' }}
				>
					<SkuSide
						tone='from'
						sku={changeover.fromSku}
						style={changeover.fromStyle}
						color={changeover.fromColor}
						size={changeover.fromSize}
						mo={changeover.fromMo}
						timestamp={
							changeover.fromEndDate ? `ends ${formatDateTime(changeover.fromEndDate)}` : undefined
						}
					/>
					<Box
						sx={{
							flexShrink: 0,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							color: colors.textMuted,
							alignSelf: 'center',
						}}
					>
						<ArrowRight size={20} strokeWidth={2.4} />
					</Box>
					<SkuSide
						tone='to'
						sku={changeover.toSku}
						style={changeover.toStyle}
						color={changeover.toColor}
						size={changeover.toSize}
						mo={changeover.toMo}
						timestamp={`starts ${formatDateTime(changeover.endDate)}`}
					/>
				</Stack>
			</Box>

			<Box
				sx={{
					border: `1px solid ${colors.border}`,
					borderRadius: `${radii.md}px`,
					p: 2,
					bgcolor: colors.bgDeep,
				}}
			>
				<Stack direction='row' alignItems='center' gap={1} mb={1.25}>
					<UserCheck size={14} color={colors.textMuted} />
					<Typography
						sx={{
							fontSize: '0.7rem',
							fontWeight: 700,
							color: colors.textMuted,
							textTransform: 'uppercase',
							letterSpacing: '0.08em',
						}}
					>
						Technician assignment
					</Typography>
					{stored?.technician ? (
						<Pill
							color={{
								fg: colors.success,
								bg: colors.successBg,
								border: colors.successBorder,
							}}
						>
							assigned
						</Pill>
					) : (
						<Pill>unassigned</Pill>
					)}
				</Stack>
				<Stack gap={1.25}>
					<Autocomplete
						freeSolo
						size='small'
						options={allTechnicians()}
						value={technician}
						onChange={(_, v) => setTechnician(typeof v === 'string' ? v : '')}
						onInputChange={(_, v) => setTechnician(v)}
						renderInput={(params) => (
							<TextField
								{...params}
								placeholder='Assign a technician (e.g. J. Smith)'
								sx={{
									'& .MuiOutlinedInput-root': {
										bgcolor: colors.surface,
										borderRadius: `${radii.md}px`,
										fontSize: '0.85rem',
									},
								}}
							/>
						)}
					/>
					<TextField
						size='small'
						multiline
						rows={2}
						placeholder='Notes (e.g. parts staged, expect 22 min)'
						value={notes}
						onChange={(e) => setNotes(e.target.value)}
						sx={{
							'& .MuiOutlinedInput-root': {
								bgcolor: colors.surface,
								borderRadius: `${radii.md}px`,
								fontSize: '0.85rem',
							},
						}}
					/>
					<Stack direction='row' gap={1} justifyContent='space-between' alignItems='center'>
						{stored?.updatedAt ? (
							<Typography sx={{ fontSize: '0.7rem', color: colors.textFaint }}>
								Saved {formatDateTime(new Date(stored.updatedAt))}
							</Typography>
						) : (
							<Box />
						)}
						<Stack direction='row' gap={1}>
							{stored?.technician || stored?.notes ? (
								<Button
									size='small'
									variant='text'
									onClick={onClear}
									sx={{
										textTransform: 'none',
										color: colors.textMuted,
										fontWeight: 600,
										fontSize: '0.78rem',
									}}
								>
									Clear
								</Button>
							) : null}
							<Button
								size='small'
								variant='contained'
								disableElevation
								onClick={onSave}
								disabled={!dirty}
								startIcon={<Check size={14} />}
								sx={{
									textTransform: 'none',
									bgcolor: colors.text,
									color: colors.surface,
									fontWeight: 600,
									fontSize: '0.78rem',
									px: 1.5,
									borderRadius: `${radii.md}px`,
									'&:hover': { bgcolor: '#1f1f1f' },
									'&.Mui-disabled': { bgcolor: colors.bgDeep, color: colors.textFaint },
								}}
							>
								Save
							</Button>
						</Stack>
					</Stack>
				</Stack>
			</Box>
		</Box>
	);
};

export default ChangeoverDetail;
