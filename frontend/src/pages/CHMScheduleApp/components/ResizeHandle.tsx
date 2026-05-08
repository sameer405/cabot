import React from 'react';
import { Box, useTheme } from '@mui/material';

interface ResizeHandleProps {
	isResizing: boolean;
	onMouseDown: (e: React.MouseEvent) => void;
}

const ResizeHandle = React.memo<ResizeHandleProps>(({ isResizing, onMouseDown }) => {
	const theme = useTheme();

	return (
		<Box
			onMouseDown={onMouseDown}
			sx={{
				position: 'absolute',
				bottom: 0,
				left: 0,
				right: 0,
				height: '6px',
				cursor: 'ns-resize',
				backgroundColor: 'transparent',
				zIndex: 10,
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
				'&:hover': {
					backgroundColor: 'rgba(25, 118, 210, 0.1)',
					'&::before': {
						content: '""',
						position: 'absolute',
						width: '40px',
						height: '3px',
						backgroundColor: theme.palette.primary.main,
						borderRadius: '2px',
					},
				},
				...(isResizing && {
					backgroundColor: 'rgba(25, 118, 210, 0.2)',
					'&::before': {
						content: '""',
						position: 'absolute',
						width: '40px',
						height: '3px',
						backgroundColor: theme.palette.primary.main,
						borderRadius: '2px',
					},
				}),
				transition: 'background-color 0.2s ease',
			}}
		/>
	);
});

ResizeHandle.displayName = 'ResizeHandle';

export default React.memo(ResizeHandle);
