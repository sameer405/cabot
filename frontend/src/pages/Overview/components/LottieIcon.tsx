import React, { useRef, useEffect } from 'react';
import Lottie from 'lottie-react';
import { Box } from '@mui/material';

interface LottieIconProps {
	animationData: any;
	size?: number;
	isPlaying?: boolean;
	initialProgress?: number; // 0 a 1, onde 0.5 = metade da animação
}

const LottieIcon: React.FC<LottieIconProps> = ({
	animationData,
	size = 40,
	isPlaying = false,
	initialProgress = 0,
}) => {
	const lottieRef = useRef<any>(null);

	useEffect(() => {
		if (lottieRef.current) {
			if (isPlaying) {
				lottieRef.current.play();
			} else {
				lottieRef.current.pause();
			}
		}
	}, [isPlaying]);

	// Define o progresso inicial quando o componente é montado
	useEffect(() => {
		const timer = setTimeout(() => {
			if (lottieRef.current && initialProgress > 0) {
				lottieRef.current.goToAndStop(initialProgress * lottieRef.current.totalFrames, true);
			}
		}, 100); // Pequeno delay para garantir que o Lottie está carregado

		return () => clearTimeout(timer);
	}, [initialProgress]);

	return (
		<Box
			sx={{
				width: size,
				height: size,
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
			}}
		>
			<Lottie
				lottieRef={lottieRef}
				animationData={animationData}
				loop={true}
				autoplay={false}
				style={{
					width: '100%',
					height: '100%',
					maxWidth: size,
					maxHeight: size,
				}}
			/>
		</Box>
	);
};

export default LottieIcon;
