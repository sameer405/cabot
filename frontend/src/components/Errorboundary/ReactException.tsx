import React from 'react';
import { Button } from '@mui/material';

import ReactExceptionIcon from './ReactExceptionIcon';
import Result from './Result';

interface IProps {
	onClick: () => void;
}

const ReactException: React.FC<IProps> = (props) => {
	return (
		<Result
			heading='Oops! Something went wrong...'
			icon={<ReactExceptionIcon />}
			subtitle1="We're sorry, but the page you are trying to access is currently experiencing issues."
			subtitle2='This could be due to a temporary problem or corruption in the page data.'
			extra={
				<Button variant='contained' onClick={props.onClick}>
					Reload
				</Button>
			}
		/>
	);
};

export default ReactException;
