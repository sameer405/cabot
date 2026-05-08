import { UseQueryResult, useQuery } from '@tanstack/react-query';

import api from '../client';
import { getToken, redirectToLogin } from '../utils/helpers';
import { useStore } from '../store';

const QUERY_KEY_TOKEN_VALIDATION = 'query-key-token-validation';

const useTokenValidation = (): UseQueryResult<null, unknown> => {
	const { setUser, setIsBasicUser } = useStore();
	return useQuery({
		queryKey: [QUERY_KEY_TOKEN_VALIDATION],
		queryFn: async () => {
			const token = getToken();

			// Local dev bypass: skip the API call so the dashboard renders without a token.
			if (!token && import.meta.env.DEV) {
				return null;
			}

			try {
				const authResponse = await api.SecurityControllerApi.validateToken({ token });
				setUser(authResponse.data);
				setIsBasicUser(authResponse.data.roleName?.includes('DataAppView') || false);
			} catch {
				redirectToLogin();
				throw 'Failed to validate';
			}
			return null;
		},
	});
};

export { QUERY_KEY_TOKEN_VALIDATION };
export default useTokenValidation;
