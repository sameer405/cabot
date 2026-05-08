import React, { useState, useEffect } from 'react';
import { Box, useTheme, Modal, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

// Importar as imagens do carrossel
import CabotHomePage from '../../../images/OverviewPageImages/Cabot_Hosiery_Home_Page.webp';
import CabotHosiery1 from '../../../images/OverviewPageImages/cabot-hosiery-1.webp';
import CabotHosiery3 from '../../../images/OverviewPageImages/Cabot-hosiery-3.webp';
import CabotHosiery4 from '../../../images/OverviewPageImages/Cabot-hosiery-4.webp';

const Carousel: React.FC = () => {
	const theme = useTheme();
	const [currentImageIndex, setCurrentImageIndex] = useState(0);
	const [isHovered, setIsHovered] = useState(false);
	const [isModalOpen, setIsModalOpen] = useState(false);

	const images = [CabotHomePage, CabotHosiery1, CabotHosiery3, CabotHosiery4];

	// Auto-rotate do carrossel (pausa quando hover)
	useEffect(() => {
		if (isHovered) return; // Pausa quando hover

		const interval = setInterval(() => {
			setCurrentImageIndex((prevIndex) => (prevIndex + 1) % images.length);
		}, 4000); // Muda a cada 4 segundos

		return () => clearInterval(interval);
	}, [images.length, isHovered]);

	const handleImageClick = () => {
		setIsModalOpen(true);
	};

	const handleCloseModal = () => {
		setIsModalOpen(false);
	};

	return (
		<>
			{/* Container do Carrossel com Galeria Lateral */}
			<Box
				sx={{
					display: 'flex',
					gap: 3,
					width: '100%',
					maxWidth: '1200px',
					margin: '0 auto',
					height: '600px',
					overflow: 'hidden',
				}}
			>
				{/* Galeria Lateral Esquerda */}
				<Box
					sx={{
						display: 'flex',
						flexDirection: 'column',
						gap: 2,
						width: '140px',
						paddingX: 1,
						pt: 1,
						height: '100%',
						overflowY: 'auto',
						overflowX: 'hidden',
						flexShrink: 0,
						'&::-webkit-scrollbar': {
							width: '6px',
						},
						'&::-webkit-scrollbar-track': {
							background: theme.palette.mode === 'dark' ? '#333' : '#f1f1f1',
							borderRadius: '3px',
						},
						'&::-webkit-scrollbar-thumb': {
							background: theme.palette.mode === 'dark' ? '#666' : '#888',
							borderRadius: '3px',
						},
						'&::-webkit-scrollbar-thumb:hover': {
							background: theme.palette.mode === 'dark' ? '#999' : '#555',
						},
					}}
				>
					{images.map((image, index) => (
						<Box
							key={index}
							onClick={() => setCurrentImageIndex(index)}
							sx={{
								width: '100%',
								height: '90px',
								borderRadius: '8px',
								overflow: 'hidden',
								cursor: 'pointer',
								border:
									currentImageIndex === index
										? `3px solid ${theme.palette.primary.main}`
										: `2px solid ${theme.palette.divider}`,
								transition: 'all 0.3s ease',
								flexShrink: 0,
								'&:hover': {
									transform: 'scale(1.05)',
									borderColor: theme.palette.primary.main,
									boxShadow: `0 4px 12px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.2)'}`,
								},
								'& img': {
									width: '100%',
									height: '100%',
									objectFit: 'cover',
									display: 'block',
								},
							}}
						>
							<img src={image} alt={`Thumbnail ${index + 1}`} loading='lazy' />
						</Box>
					))}
				</Box>

				{/* Carrossel Principal */}
				<Box
					onMouseEnter={() => setIsHovered(true)}
					onMouseLeave={() => setIsHovered(false)}
					sx={{
						position: 'relative',
						flex: 1,
						height: '100%',
						borderRadius: '16px',
						overflow: 'hidden',
						boxShadow: `0 8px 32px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.15)'}`,
						cursor: 'pointer',
						transition: 'transform 0.3s ease, box-shadow 0.3s ease',
						'&:hover': {
							transform: 'scale(1.02)',
							boxShadow: `0 12px 40px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.7)' : 'rgba(0, 0, 0, 0.25)'}`,
						},
					}}
					onClick={handleImageClick}
				>
					{images.map((image, index) => (
						<Box
							key={index}
							sx={{
								position: 'absolute',
								top: 0,
								left: 0,
								width: '100%',
								height: '100%',
								opacity: index === currentImageIndex ? 1 : 0,
								transform: `translateX(${(index - currentImageIndex) * 100}%)`,
								transition: 'all 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
								'& img': {
									width: '100%',
									height: '100%',
									objectFit: 'cover',
									borderRadius: '16px',
								},
							}}
						>
							<img src={image} alt={`Cabot Hosiery ${index + 1}`} loading='lazy' />
						</Box>
					))}
				</Box>
			</Box>

			{/* Modal para expandir imagem */}
			<Modal
				open={isModalOpen}
				onClose={handleCloseModal}
				sx={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					backdropFilter: 'blur(8px)',
				}}
			>
				<Box
					sx={{
						position: 'relative',
						maxWidth: '90vw',
						maxHeight: '90vh',
						backgroundColor: theme.palette.background.paper,
						borderRadius: '16px',
						overflow: 'hidden',
						boxShadow: `0 20px 60px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.8)' : 'rgba(0, 0, 0, 0.3)'}`,
					}}
				>
					{/* Botão de fechar */}
					<IconButton
						onClick={handleCloseModal}
						sx={{
							position: 'absolute',
							top: '16px',
							right: '16px',
							backgroundColor: theme.palette.background.paper,
							color: theme.palette.text.primary,
							zIndex: 1,
							'&:hover': {
								backgroundColor: theme.palette.action.hover,
							},
							boxShadow: `0 4px 12px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.2)'}`,
						}}
					>
						<CloseIcon />
					</IconButton>

					{/* Imagem expandida */}
					<img
						src={images[currentImageIndex]}
						alt={`Cabot Hosiery ${currentImageIndex + 1} - Expandida`}
						style={{
							width: '100%',
							height: '100%',
							objectFit: 'contain',
							display: 'block',
						}}
					/>

					{/* Indicadores do modal */}
					<Box
						sx={{
							position: 'absolute',
							bottom: '16px',
							left: '50%',
							transform: 'translateX(-50%)',
							display: 'flex',
							gap: '8px',
							backgroundColor: theme.palette.background.paper,
							padding: '8px 16px',
							borderRadius: '20px',
							boxShadow: `0 4px 12px ${theme.palette.mode === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.2)'}`,
						}}
					>
						{images.map((_, index) => (
							<Box
								key={index}
								sx={{
									width: '12px',
									height: '12px',
									borderRadius: '50%',
									backgroundColor:
										index === currentImageIndex
											? theme.palette.primary.main
											: theme.palette.mode === 'dark'
												? 'rgba(255, 255, 255, 0.3)'
												: 'rgba(0, 0, 0, 0.3)',
									transition: 'all 0.3s ease',
									cursor: 'pointer',
									'&:hover': {
										backgroundColor: theme.palette.primary.main,
										transform: 'scale(1.2)',
									},
								}}
								onClick={() => setCurrentImageIndex(index)}
							/>
						))}
					</Box>
				</Box>
			</Modal>
		</>
	);
};

export default Carousel;
