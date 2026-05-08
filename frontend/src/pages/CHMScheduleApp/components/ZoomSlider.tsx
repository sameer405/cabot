import React from 'react';
import { Slider, Box, Typography } from '@mui/material';

interface ZoomSliderProps {
	value: number;
	onChange: (value: number) => void;
	onDragStart?: () => void;
	onDragEnd?: () => void;
	min?: number;
	max?: number;
	step?: number;
}

const ZoomSlider: React.FC<ZoomSliderProps> = ({
	value,
	onChange,
	onDragStart,
	onDragEnd,
	min = 0,
	max = 100,
	step = 1,
}) => {
	const handleChange = (_: Event, newValue: number | number[]) => {
		const numValue = Array.isArray(newValue) ? newValue[0] : newValue;
		onChange(numValue);
	};

	const handleDragStart = () => {
		if (onDragStart) {
			onDragStart();
		}
	};

	const handleDragEnd = () => {
		if (onDragEnd) {
			onDragEnd();
		}
	};

	return (
		<Box sx={{ width: 100, display: 'flex', alignItems: 'center', gap: 1 }}>
			<Typography variant='caption' sx={{ fontSize: '0.75rem', color: 'text.secondary', minWidth: 40 }}>
				Zoom
			</Typography>
			<Slider
				value={value}
				onChange={handleChange}
				onChangeCommitted={handleDragEnd}
				onMouseDown={handleDragStart}
				onTouchStart={handleDragStart}
				min={min}
				max={max}
				step={step}
				size='small'
				sx={{
					width: 100,
					color: 'primary.main',
					'& .MuiSlider-thumb': {
						width: 16,
						height: 16,
					},
					'& .MuiSlider-track': {
						height: 4,
					},
					'& .MuiSlider-rail': {
						height: 4,
					},
					'& .MuiSlider-valueLabel': {
						top: 'auto',
						bottom: '-30px',
					},
				}}
			/>
		</Box>
	);
};

export default ZoomSlider;
