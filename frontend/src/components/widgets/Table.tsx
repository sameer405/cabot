import React from 'react';
import { DataGrid, DataGridProps } from '@mui/x-data-grid';
import { useTheme } from '@mui/material/styles';

interface TableProps extends DataGridProps {
	height?: string;
}

const Table: React.FC<TableProps> = (props) => {
	const { hideFooter = true, height, ...rest } = props;
	const theme = useTheme();
	const isDarkMode = theme.palette.mode === 'dark';

	const background = isDarkMode ? 'rgb(100, 100, 100)' : theme.palette.background.paper;

	const headerBackground = isDarkMode ? 'rgb(58, 58, 58)' : theme.palette.secondary.main;

	const borderColor = isDarkMode ? '#d7d3d3' : theme.palette.divider;

	const textColor = theme.palette.text.primary;

	return (
		<DataGrid
			sx={{
				width: 'fit-content',
				maxWidth: '100%',
				minWidth: '100%',
				borderRadius: '6px',
				background: background,
				height: height || 'auto',
				border: `1px solid ${borderColor}`,
				position: 'relative',

				'& .MuiDataGrid-columnHeaders': {
					background: headerBackground,
					color: textColor,
					position: 'sticky',
					top: 0,
					zIndex: 10,
					boxShadow: '0 2px 4px rgba(0,0,0,0.1)',

					'& .MuiDataGrid-columnHeader': {
						borderRight: `1px solid ${borderColor}`,
						borderBottom: `1px solid ${borderColor}`,
						'&:last-of-type': {
							borderRight: 'none',
						},
						'& .MuiIconButton-root': {
							color: textColor,
							opacity: 1,
						},
						'& .MuiDataGrid-columnSeparator': {
							color: isDarkMode ? '#878787' : borderColor,
						},
					},
				},

				'& .MuiDataGrid-virtualScroller': {
					overflow: 'auto !important',
					'&::-webkit-scrollbar': {
						width: '8px',
						height: '8px',
					},
					'&::-webkit-scrollbar-track': {
						background: isDarkMode ? '#333' : '#f1f1f1',
					},
					'&::-webkit-scrollbar-thumb': {
						background: isDarkMode ? '#666' : '#888',
						borderRadius: '4px',
					},
					'&::-webkit-scrollbar-thumb:hover': {
						background: isDarkMode ? '#999' : '#555',
					},
				},

				'& .MuiDataGrid-main': {
					position: 'relative',
				},

				'& .MuiDataGrid-row .MuiDataGrid-cell': {
					borderRight: `1px solid ${borderColor}`,
					borderBottom: `1px solid ${borderColor}`,
					color: textColor,
					'&:last-of-type': {
						borderRight: 'none',
					},
				},
			}}
			columnHeaderHeight={40}
			getRowHeight={() => 40}
			hideFooter={hideFooter}
			{...rest}
		/>
	);
};

export default Table;
