import React, { useMemo } from 'react';
import { Chip, useTheme } from '@mui/material';

interface TableChipsProps {
	schedulesCount: number;
	visibleMachinesCount: number;
	totalMachinesCount: number;
	scheduledMOsCount: number;
	visibleMOsCount: number;
}

const TableChips = React.memo<TableChipsProps>(
	({ schedulesCount, visibleMachinesCount, totalMachinesCount, scheduledMOsCount, visibleMOsCount }) => {
		const theme = useTheme();

		const chips = useMemo(() => {
			const result = [
				<Chip
					key='schedules'
					label={`${schedulesCount} schedules`}
					size='small'
					sx={{
						backgroundColor: theme.palette.primary.main,
						color: 'white',
						fontWeight: 600,
					}}
				/>,
			];

			if (visibleMachinesCount < totalMachinesCount) {
				result.push(
					<Chip
						key='machines'
						label={`${visibleMachinesCount} machines visible`}
						size='small'
						sx={{
							backgroundColor: '#1976d2',
							color: 'white',
							fontWeight: 700,
							fontSize: '0.75rem',
							'&:hover': {
								backgroundColor: '#1565c0',
							},
						}}
					/>,
				);
			}

			if (scheduledMOsCount > visibleMOsCount) {
				result.push(
					<Chip
						key='filtered'
						label={`${scheduledMOsCount - visibleMOsCount} filtered out`}
						size='small'
						sx={{
							backgroundColor: theme.palette.grey[500],
							color: 'white',
							fontWeight: 600,
						}}
					/>,
				);
			}

			return result;
		}, [schedulesCount, visibleMachinesCount, totalMachinesCount, scheduledMOsCount, visibleMOsCount, theme]);

		return <>{chips}</>;
	},
);

TableChips.displayName = 'TableChips';

export default React.memo(TableChips);

