import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import Lottie from 'lottie-react';
import inProgressAnimation from '../../images/Lottie/LapTopLottie.json';

interface InProgressInfoProps {
	pageName: string;
}

const InProgressInfo: React.FC<InProgressInfoProps> = ({ pageName }) => {
	const theme = useTheme();

	return (
		<Box
			display='flex'
			flexDirection='column'
			alignItems='center'
			justifyContent='center'
			height='calc(100vh - 200px)'
			textAlign='center'
			px={4}
		>
			<Box width={400}>
				<Lottie animationData={inProgressAnimation} loop />
			</Box>
			<Typography variant='h5' fontWeight={600} color={theme.palette.text.primary} mt={4}>
				{`${pageName} Page is under construction`}
			</Typography>
			<Typography variant='body1' color={theme.palette.text.secondary} mt={1}>
				This section is currently being developed. Please check back soon!
			</Typography>
		</Box>
	);
};

export default InProgressInfo;
