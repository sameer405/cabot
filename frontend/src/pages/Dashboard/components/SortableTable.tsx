import React, { useMemo, useState } from 'react';
import { Box, Stack, Typography, ButtonBase } from '@mui/material';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { colors, radii } from '../styles';

export interface SortableColumn<T> {
	key: string;
	header: React.ReactNode;
	width?: number | string;
	align?: 'left' | 'right' | 'center';
	sortValue?: (row: T) => number | string;
	render: (row: T, idx: number) => React.ReactNode;
	mono?: boolean;
}

interface Props<T> {
	rows: T[];
	columns: SortableColumn<T>[];
	getRowId: (row: T) => string;
	defaultSort?: { key: string; direction: 'asc' | 'desc' };
	onSelect?: (row: T) => void;
	selectedId?: string | null;
	emptyMessage?: string;
	maxHeight?: number | string;
	highlightRow?: (row: T, idx: number) => boolean;
	// When provided, each row gets an expander chevron in a leading column.
	// Returning null/undefined hides the chevron for that row.
	getExpandedContent?: (row: T) => React.ReactNode | null | undefined;
}

function SortableTable<T>({
	rows,
	columns,
	getRowId,
	defaultSort,
	onSelect,
	selectedId,
	emptyMessage = 'No rows.',
	maxHeight,
	highlightRow,
	getExpandedContent,
}: Props<T>) {
	const [sort, setSort] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(defaultSort ?? null);
	const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
	const expandable = !!getExpandedContent;
	const totalCols = columns.length + (expandable ? 1 : 0);

	const sortedRows = useMemo(() => {
		if (!sort) return rows;
		const col = columns.find((c) => c.key === sort.key);
		if (!col || !col.sortValue) return rows;
		const valFn = col.sortValue;
		const dir = sort.direction === 'asc' ? 1 : -1;
		return [...rows].sort((a, b) => {
			const va = valFn(a);
			const vb = valFn(b);
			if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
			return String(va).localeCompare(String(vb)) * dir;
		});
	}, [rows, sort, columns]);

	const onHeaderClick = (key: string) => {
		setSort((prev) => {
			if (!prev || prev.key !== key) return { key, direction: 'desc' };
			if (prev.direction === 'desc') return { key, direction: 'asc' };
			return null;
		});
	};

	return (
		<Box
			sx={{
				border: `1px solid ${colors.border}`,
				borderRadius: `${radii.lg}px`,
				bgcolor: colors.surface,
				overflow: 'hidden',
			}}
		>
			<Box sx={{ overflow: 'auto', maxHeight }}>
				<Box
					component='table'
					sx={{
						width: '100%',
						borderCollapse: 'separate',
						borderSpacing: 0,
						fontSize: '0.83rem',
					}}
				>
					<Box component='thead' sx={{ position: 'sticky', top: 0, zIndex: 1 }}>
						<Box component='tr'>
							{expandable ? (
								<Box
									component='th'
									sx={{
										width: 36,
										px: 0.5,
										py: 1,
										bgcolor: colors.bgDeep,
										borderBottom: `1px solid ${colors.border}`,
									}}
								/>
							) : null}
							{columns.map((col) => {
								const sortable = !!col.sortValue;
								const isActive = sort?.key === col.key;
								const SortIcon = !isActive
									? ArrowUpDown
									: sort.direction === 'desc'
										? ArrowDown
										: ArrowUp;
								return (
									<Box
										key={col.key}
										component='th'
										sx={{
											textAlign: col.align ?? 'left',
											fontWeight: 600,
											fontSize: '0.7rem',
											textTransform: 'uppercase',
											letterSpacing: '0.06em',
											color: colors.textMuted,
											px: 1.5,
											py: 1,
											bgcolor: colors.bgDeep,
											borderBottom: `1px solid ${colors.border}`,
											width: col.width,
											whiteSpace: 'nowrap',
										}}
									>
										{sortable ? (
											<ButtonBase
												onClick={() => onHeaderClick(col.key)}
												sx={{
													fontFamily: 'inherit',
													fontWeight: 'inherit',
													fontSize: 'inherit',
													textTransform: 'inherit',
													letterSpacing: 'inherit',
													color: isActive ? colors.text : 'inherit',
													gap: 0.5,
													justifyContent:
														col.align === 'right'
															? 'flex-end'
															: col.align === 'center'
																? 'center'
																: 'flex-start',
													width: '100%',
													'&:hover': { color: colors.text },
												}}
											>
												{col.header}
												<SortIcon size={11} strokeWidth={2.4} />
											</ButtonBase>
										) : (
											col.header
										)}
									</Box>
								);
							})}
						</Box>
					</Box>
					<Box component='tbody'>
						{sortedRows.length === 0 ? (
							<Box component='tr'>
								<Box
									component='td'
									colSpan={totalCols}
									sx={{
										p: 4,
										textAlign: 'center',
										color: colors.textSubtle,
										fontSize: '0.85rem',
									}}
								>
									{emptyMessage}
								</Box>
							</Box>
						) : (
							sortedRows.map((row, idx) => {
								const id = getRowId(row);
								const selected = selectedId === id;
								const highlight = highlightRow?.(row, idx) ?? false;
								const expandedContent = expandable ? getExpandedContent!(row) : null;
								const canExpand = expandable && expandedContent != null;
								const isOpen = canExpand && expanded.has(id);
								const rowClickable = !!onSelect || canExpand;
								const handleRowClick = () => {
									if (onSelect) onSelect(row);
									else if (canExpand) {
										setExpanded((prev) => {
											const next = new Set(prev);
											if (next.has(id)) next.delete(id);
											else next.add(id);
											return next;
										});
									}
								};
								return (
									<React.Fragment key={id}>
										<Box
											component='tr'
											onClick={rowClickable ? handleRowClick : undefined}
											sx={{
												cursor: rowClickable ? 'pointer' : 'default',
												bgcolor: selected
													? 'rgba(10,10,10,0.04)'
													: isOpen
														? 'rgba(10,10,10,0.025)'
														: highlight
															? 'rgba(239,68,68,0.04)'
															: 'transparent',
												transition: 'background-color 120ms ease',
												'&:hover': rowClickable
													? {
															bgcolor: selected
																? 'rgba(10,10,10,0.06)'
																: 'rgba(10,10,10,0.035)',
														}
													: undefined,
											}}
										>
											{expandable ? (
												<Box
													component='td'
													sx={{
														width: 36,
														px: 0.5,
														py: 1.1,
														borderBottom: isOpen
															? 'none'
															: `1px solid ${colors.border}`,
														textAlign: 'center',
														verticalAlign: 'middle',
													}}
												>
													{canExpand ? (
														<ButtonBase
															onClick={(e) => {
																e.stopPropagation();
																setExpanded((prev) => {
																	const next = new Set(prev);
																	if (next.has(id)) next.delete(id);
																	else next.add(id);
																	return next;
																});
															}}
															sx={{
																width: 22,
																height: 22,
																borderRadius: `${radii.sm}px`,
																color: colors.textMuted,
																transition: 'transform 150ms ease, background-color 120ms ease',
																transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
																'&:hover': { bgcolor: 'rgba(10,10,10,0.06)', color: colors.text },
															}}
															aria-label={isOpen ? 'Collapse row' : 'Expand row'}
														>
															<ChevronRight size={14} strokeWidth={2.4} />
														</ButtonBase>
													) : null}
												</Box>
											) : null}
											{columns.map((col) => (
												<Box
													key={col.key}
													component='td'
													sx={{
														textAlign: col.align ?? 'left',
														px: 1.5,
														py: 1.1,
														borderBottom: isOpen
															? 'none'
															: `1px solid ${colors.border}`,
														color: colors.text,
														fontFamily: col.mono ? 'JetBrains Mono, monospace' : 'inherit',
														fontVariantNumeric: 'tabular-nums',
														verticalAlign: 'middle',
													}}
												>
													{col.render(row, idx)}
												</Box>
											))}
										</Box>
										{isOpen ? (
											<Box component='tr'>
												<Box
													component='td'
													colSpan={totalCols}
													sx={{
														p: 0,
														borderBottom: `1px solid ${colors.border}`,
														bgcolor: colors.bgDeep,
													}}
												>
													<Box sx={{ px: 2, py: 1.5 }}>{expandedContent}</Box>
												</Box>
											</Box>
										) : null}
									</React.Fragment>
								);
							})
						)}
					</Box>
				</Box>
			</Box>
			{rows.length > 0 ? (
				<Stack
					direction='row'
					justifyContent='space-between'
					sx={{
						px: 1.5,
						py: 0.85,
						bgcolor: colors.bgDeep,
						borderTop: `1px solid ${colors.border}`,
					}}
				>
					<Typography sx={{ fontSize: '0.7rem', color: colors.textSubtle, fontWeight: 500 }}>
						{rows.length} {rows.length === 1 ? 'row' : 'rows'}
					</Typography>
					{sort ? (
						<Typography sx={{ fontSize: '0.7rem', color: colors.textSubtle, fontWeight: 500 }}>
							sorted by {String(columns.find((c) => c.key === sort.key)?.header ?? sort.key)} ·{' '}
							{sort.direction}
						</Typography>
					) : null}
				</Stack>
			) : null}
		</Box>
	);
}

export default SortableTable;
