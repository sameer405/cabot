import React from 'react';
import { Changeovers } from '../types';

interface FooterProps {
	machineCount: number;
	scheduledMOCount: number;
	changeovers: Changeovers;
}

const Footer: React.FC<FooterProps> = ({ machineCount, scheduledMOCount, changeovers }) => {
	return (
		<div className='bg-white border-t px-6 py-2'>
			<div className='flex items-center justify-between text-sm text-gray-600'>
				<div>
					Showing {machineCount} machines | {scheduledMOCount} scheduled MOs
				</div>
				<div className='flex items-center gap-4'>
					<div>
						Changeovers: Style: {changeovers.style}, Color: {changeovers.color}, Size: {changeovers.size}
					</div>
					<div>Last updated: {new Date().toLocaleTimeString()}</div>
				</div>
			</div>
		</div>
	);
};

export default React.memo(Footer);
