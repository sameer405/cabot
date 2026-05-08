import React, { PropsWithChildren } from 'react';

import api from '../../client';
import { getToken, redirectToLogin } from '../../utils/helpers';

const withToken = (Component: React.JSXElementConstructor<PropsWithChildren>): React.FC<PropsWithChildren> => {
	const Providers: React.FC<PropsWithChildren> = (props) => {
		const token = getToken();

		if (token) {
			api.init(token);
			return <Component {...props} />;
		}

		// Local dev bypass: no token → just render so the dashboard can be previewed.
		if (import.meta.env.DEV) {
			return <Component {...props} />;
		}

		redirectToLogin();
		return null;
	};

	return Providers;
};

export default withToken;
