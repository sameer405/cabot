import React from 'react';
import ReactDOM from 'react-dom/client';
import { PostHogProvider } from 'posthog-js/react';
import { initPostHog, posthog } from './posthog';

import './styles/styles.css';
import Providers from './components/auth/Providers.tsx';
import ErrorBoundary from './components/Errorboundary/ErrorBoundary.tsx';
import SecuredApp from './components/auth/SecuredApp.tsx';

// Initialize PostHog
initPostHog();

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
