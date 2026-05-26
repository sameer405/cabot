import React, { PropsWithChildren } from 'react';

import api from '../../client';
import { getToken, redirectToLogin } from '../../utils/helpers';

const withToken = (Component: React.JSXElementConstructor<PropsWithChildren>): React.FC<PropsWithChildren> => {
	const Providers: React.FC<PropsWithChildren> = (props) => {
		// Local dev bypass: init the API with a dummy token. The local backend
		// (see backend/routers/local_fs.py) doesn't validate tokens, and we want
		// `yarn dev` to come up without any platform interaction.
		if (import.meta.env.DEV) {
			api.init('local-dev-token');
			return <Component {...props} />;
		}

		const token = getToken();

		if (token) {
			api.init(token);
			return <Component {...props} />;
		} else {
			redirectToLogin();
			return null;
		}
	};

	return Providers;
};

export default withToken;
