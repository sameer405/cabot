import React from 'react';
import ReactDOM from 'react-dom/client';
import axios from 'axios';
import { PostHogProvider } from 'posthog-js/react';
import { initPostHog, posthog } from './posthog';

import './styles/styles.css';
import Providers from './components/auth/Providers.tsx';
import ErrorBoundary from './components/Errorboundary/ErrorBoundary.tsx';
import SecuredApp from './components/auth/SecuredApp.tsx';

// Initialize PostHog
initPostHog();

// In local dev, signed URLs point to cloud storage (GCS) which blocks localhost via CORS.
// Route those requests through the Vite file-proxy middleware instead.
if (import.meta.env.DEV) {
	axios.interceptors.request.use((config) => {
		if (config.url?.startsWith('https://')) {
			config.url = `/file-proxy?url=${encodeURIComponent(config.url)}`;
		}
		return config;
	});
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
	<React.StrictMode>
		<PostHogProvider client={posthog}>
			<ErrorBoundary>
				<Providers>
					<SecuredApp />
				</Providers>
			</ErrorBoundary>
		</PostHogProvider>
	</React.StrictMode>,
);
