import React, { PropsWithChildren } from 'react';

import useTokenValidation from '../../hooks/useTokenValidation';
import withToken from './withToken';
import Spinner from '../widgets/Spinner';

const RCAuthProvider: React.FC<PropsWithChildren> = (props) => {
	const { isLoading, isError, isSuccess } = useTokenValidation();

	if (isLoading) {
		return <Spinner />;
	}

	if (isError) {
		return <>Not Authenticated...</>;
	}

	if (isSuccess) {
		return props.children;
	}

	return null;
};

export default withToken(RCAuthProvider);
