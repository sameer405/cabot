import React, { createContext, useContext, useState, ReactNode } from 'react';
import { Snackbar, Alert, AlertColor } from '@mui/material';
import { RC_ORANGE } from '../utils/constants';

interface ToastContextType {
	showToast: (message: string, severity?: AlertColor) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
	const context = useContext(ToastContext);
	if (!context) {
		throw new Error('useToast deve ser usado dentro de um ToastProvider');
	}
	return context;
};

interface ToastProviderProps {
	children: ReactNode;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState('');
	const [severity, setSeverity] = useState<AlertColor>('success');

	const showToast = (message: string, severity: AlertColor = 'success') => {
		setMessage(message);
		setSeverity(severity);
		setOpen(true);
	};

	const handleClose = (__?: React.SyntheticEvent | Event, reason?: string) => {
		if (reason === 'clickaway') {
			return;
		}
		setOpen(false);
	};

	return (
		<ToastContext.Provider value={{ showToast }}>
			{children}
			<Snackbar
				open={open}
				autoHideDuration={10000}
				onClose={handleClose}
				anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
				sx={{
					'& .MuiSnackbarContent-root': {
						minWidth: '300px',
						maxWidth: '600px',
					},
				}}
			>
				<Alert
					onClose={handleClose}
					severity={severity}
					sx={{
						width: '100%',
						fontSize: '0.9rem',
						fontWeight: 500,
						boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
						borderRadius: '8px',
						...(severity === 'warning' && {
							backgroundColor: RC_ORANGE,
							color: 'white',
							'& .MuiAlert-icon': {
								color: 'white',
							},
						}),
					}}
				>
					{message}
				</Alert>
			</Snackbar>
		</ToastContext.Provider>
	);
};
