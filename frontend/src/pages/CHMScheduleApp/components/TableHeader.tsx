import React from 'react';
import { Box, Typography, IconButton, Button, Tooltip, Badge, useTheme } from '@mui/material';
import { ChevronUp, ChevronDown, Maximize2, Filter } from 'lucide-react';

interface TableHeaderProps {
	showTable: boolean;
	onToggle: () => void;
	onExpand?: () => void;
	onFilterClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
	hasActiveFilters?: boolean;
	children: React.ReactNode;
}

const TableHeader = React.memo<TableHeaderProps>(
	({ showTable, onToggle, onExpand, onFilterClick, hasActiveFilters = false, children }) => {
		const theme = useTheme();

		return (
			<Box
				onClick={onToggle}
				sx={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					p: 2,
					backgroundColor: theme.palette.grey[50],
					borderBottom: 1,
					borderColor: 'divider',
					cursor: 'pointer',
					'&:hover': {
						backgroundColor: theme.palette.grey[100],
					},
					transition: 'background-color 0.2s ease',
				}}
			>
				<Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1 }}>
					<Typography variant='h6' sx={{ fontWeight: 700, color: theme.palette.text.primary }}>
						Schedule Data Table
					</Typography>
					{children}
				</Box>
				<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
					{onFilterClick && (
						<Tooltip title='Filter scheduled MOs' arrow>
							<span>
								<Badge
									badgeContent=''
									color='error'
									invisible={!hasActiveFilters}
									sx={{
										'& .MuiBadge-badge': {
											right: 4,
											top: 4,
											width: 8,
											height: 8,
											minWidth: 8,
										},
									}}
								>
									<Button
										variant='outlined'
										onClick={(e) => {
											e.stopPropagation();
											if (onFilterClick) {
												onFilterClick(e);
											}
										}}
										size='small'
										startIcon={<Filter size={16} />}
										sx={{
											color: hasActiveFilters ? 'violet.600' : theme.palette.text.primary,
											borderColor: hasActiveFilters ? 'violet.600' : 'divider',
											backgroundColor: hasActiveFilters ? 'violet.50' : 'transparent',
											textTransform: 'none',
											minWidth: 'auto',
											px: 1.5,
											py: 0.5,
											fontWeight: hasActiveFilters ? 600 : 400,
											'&:hover': {
												backgroundColor: hasActiveFilters
													? 'violet.100'
													: theme.palette.action.hover,
												borderColor: hasActiveFilters ? 'violet.700' : 'divider',
												color: hasActiveFilters ? 'violet.700' : theme.palette.text.primary,
											},
										}}
									>
										Filter
									</Button>
								</Badge>
							</span>
						</Tooltip>
					)}
					{onExpand && (
						<IconButton
							onClick={(e) => {
								e.stopPropagation();
								onExpand();
							}}
							size='small'
							sx={{
								color: theme.palette.text.primary,
								'&:hover': {
									backgroundColor: theme.palette.action.hover,
								},
							}}
							title='Expand to full screen'
						>
							<Maximize2 size={18} />
						</IconButton>
					)}
					<IconButton
						onClick={(e) => {
							e.stopPropagation();
							onToggle();
						}}
						size='small'
						sx={{
							color: theme.palette.text.primary,
							'&:hover': {
								backgroundColor: theme.palette.action.hover,
							},
						}}
					>
						{showTable ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
					</IconButton>
				</Box>
			</Box>
		);
	},
);

TableHeader.displayName = 'TableHeader';

export default React.memo(TableHeader);
