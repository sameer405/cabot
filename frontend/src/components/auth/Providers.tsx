import React, { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@mui/material/styles';

import RCAuthProvider from './RCAuthProvider';
import { lightTheme } from '../../theme/theme';
import { AppStoreProvider } from '../../store';

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			retry: false,
			refetchOnMount: true,
			refetchOnWindowFocus: false,
			staleTime: Infinity,
		},
	},
});

const Providers: React.FC<PropsWithChildren> = (props) => {
	return (
		<AppStoreProvider>
			<QueryClientProvider client={queryClient}>
				<ThemeProvider theme={lightTheme}>
					<RCAuthProvider>{props.children}</RCAuthProvider>
				</ThemeProvider>
			</QueryClientProvider>
		</AppStoreProvider>
	);
};

export default Providers;
