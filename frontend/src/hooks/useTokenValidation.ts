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
			// Local dev bypass: skip the platform validateToken call and set a
			// synthetic user so consumers (`useStore().user`) don't read nulls.
			if (import.meta.env.DEV) {
				setUser({
					id: 'local-dev-user',
					email: 'local@dev',
					firstName: 'Local',
					lastName: 'Dev',
					roleName: 'Admin',
				} as never);
				setIsBasicUser(false);
				return null;
			}

			const token = getToken();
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
