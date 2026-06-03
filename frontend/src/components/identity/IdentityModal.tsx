import React from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { Eye, UserCog } from 'lucide-react';

import { PlannerIdentity } from '../../utils/constants';

interface IdentityModalProps {
	open: boolean;
	currentIdentity: PlannerIdentity | null;
	onSelect: (id: PlannerIdentity) => void;
	onClose?: () => void;
}

interface IdentityOption {
	id: PlannerIdentity;
	label: string;
	description: string;
	icon: React.ReactNode;
}

const OPTIONS: IdentityOption[] = [
	{
		id: 'kari',
		label: 'I am Kari',
		description: 'Editor for the machines assigned to Kari (Northfield + Waterbury).',
		icon: <UserCog size={24} />,
	},
	{
		id: 'mark',
		label: 'I am Mark',
		description: 'Editor for the machines assigned to Mark (Northfield).',
		icon: <UserCog size={24} />,
	},
	{
		id: 'other',
		label: 'Other (view-only)',
		description: 'View all schedules. No edit mode.',
		icon: <Eye size={24} />,
	},
];

const IdentityModal: React.FC<IdentityModalProps> = ({ open, currentIdentity, onSelect, onClose }) => {
	const isFirstTimeSelection = currentIdentity === null;

	return (
		<Dialog
			open={open}
			onClose={isFirstTimeSelection ? undefined : onClose}
			disableEscapeKeyDown={isFirstTimeSelection}
			maxWidth='sm'
			fullWidth
		>
			<DialogTitle sx={{ fontWeight: 700, pb: 1 }}>Who is using this app?</DialogTitle>
			<DialogContent>
				<Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
					Pick your role so the app knows which machines you can edit. This setting stays on
					this device until you change it from the toolbar.
				</Typography>
				<Box display='flex' flexDirection='column' gap={1.25}>
					{OPTIONS.map((option) => {
						const selected = currentIdentity === option.id;
						return (
							<Button
								key={option.id}
								onClick={() => onSelect(option.id)}
								variant={selected ? 'contained' : 'outlined'}
								size='large'
								sx={{
									justifyContent: 'flex-start',
									textTransform: 'none',
									py: 1.5,
									px: 2,
									textAlign: 'left',
								}}
								startIcon={option.icon}
							>
								<Box ml={1} flex={1}>
									<Typography fontWeight={700} fontSize='0.95rem'>
										{option.label}
									</Typography>
									<Typography
										variant='caption'
										color={selected ? 'inherit' : 'text.secondary'}
										sx={{ display: 'block', lineHeight: 1.3, mt: 0.25 }}
									>
										{option.description}
									</Typography>
								</Box>
							</Button>
						);
					})}
				</Box>
			</DialogContent>
			{!isFirstTimeSelection && onClose && (
				<DialogActions>
					<Button onClick={onClose} color='inherit'>
						Cancel
					</Button>
				</DialogActions>
			)}
		</Dialog>
	);
};

export default IdentityModal;
