import React, { Suspense, lazy, useEffect } from 'react';
import { usePostHog } from 'posthog-js/react';
import { MemoryRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Stack, useTheme } from '@mui/material';
import NavigationBar from './components/widgets/NavigationBar';
import IdentityModal from './components/identity/IdentityModal';
import './styles/styles.css';
import { IDataAppDetails } from './hooks/useDataAppBySlug';
import _ from 'lodash';
import { ProtheusDataProvider } from './store/ProtheusDataContext';
import { ToastProvider } from './store/ToastContext';
import Spinner from './components/widgets/Spinner';
import usePlannerIdentity from './hooks/usePlannerIdentity';
import { ScheduleSite, scheduleSitePath, getPersistedScheduleSite } from './utils/scheduleLocation';

// Lazy load pages for code splitting
const CHMScheduleApp = lazy(() => import('./pages/CHMScheduleApp/CHMScheduleApp'));

// Renders the global identity modal — shown forced-open on first launch and
// re-openable from the Toolbar Switch button.
const IdentityModalHost: React.FC = () => {
	const { identity, isModalOpen, setIdentity, closeModal } = usePlannerIdentity();
	return (
		<IdentityModal
			open={isModalOpen}
			currentIdentity={identity}
			onSelect={setIdentity}
			onClose={closeModal}
		/>
	);
};

// Decode JWT token payload to get tenantId
function decodeJWT(token: string) {
	try {
		const base64Url = token.split('.')[1];
		const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
		const jsonPayload = decodeURIComponent(
			atob(base64)
				.split('')
				.map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
				.join(''),
		);
		return JSON.parse(jsonPayload);
	} catch (e) {
		console.error('[PostHog] Failed to decode token:', e);
		return null;
	}
}

const App: React.FC<{ data: IDataAppDetails }> = () => {
	const theme = useTheme();
	const posthog = usePostHog();

	// PostHog user identification for RapidCanvas
	useEffect(() => {
		const token = localStorage.getItem('token');

		if (token && posthog) {
			const jwtPayload = decodeJWT(token);
			const tenantId = jwtPayload?.tenantId;

			if (tenantId) {
				fetch('https://app.rapidcanvas.ai/api/token/validation', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
					},
					body: JSON.stringify({ token: token, tenantId: tenantId }),
				})
					.then((res) => res.json())
					.then((userData) => {
						if (userData.userEmail || userData.userId) {
							const previousUserId = localStorage.getItem('posthog_user_id');

							// Only reset when switching between different identified users
							if (previousUserId && previousUserId !== userData.userId) {
								posthog.reset();
								if (import.meta.env.DEV) {
									console.log(
										'[PostHog] Reset: switching from',
										previousUserId,
										'to',
										userData.userId,
									);
								}
							}

							localStorage.setItem('posthog_user_id', userData.userId);

							posthog.identify(userData.userId, {
								email: userData.userEmail,
								name: userData.tenantName,
								tenantId: userData.tenantId,
								roleName: userData.roleName,
							});

							// CRITICAL: Capture pageview AFTER identify
							posthog.capture('$pageview');
							if (import.meta.env.DEV) {
								console.log('[PostHog] User identified:', userData.userEmail);
							}
						}
					})
					.catch((err) => {
						if (import.meta.env.DEV) {
							console.error('[PostHog] Failed to fetch user info:', err);
						}
					});
			}
		}
	}, [posthog]);

	return (
		<ProtheusDataProvider>
			<ToastProvider>
				<IdentityModalHost />
				<MemoryRouter
					initialEntries={[scheduleSitePath(getPersistedScheduleSite())]}
					future={{
						v7_startTransition: true,
						v7_relativeSplatPath: true,
					}}
				>
					<Stack direction='column' height='100%' gap='0px' bgcolor={theme.palette.background.default}>
						<NavigationBar />
						<Suspense fallback={<Spinner />}>
							<Routes>
								<Route
									path='/'
									element={<Navigate to={scheduleSitePath(getPersistedScheduleSite())} replace />}
								/>
								<Route
									path={scheduleSitePath(ScheduleSite.Northfield)}
									element={
										<CHMScheduleApp
											key={ScheduleSite.Northfield}
											location={ScheduleSite.Northfield}
										/>
									}
								/>
								<Route
									path={scheduleSitePath(ScheduleSite.Waterbury)}
									element={
										<CHMScheduleApp
											key={ScheduleSite.Waterbury}
											location={ScheduleSite.Waterbury}
										/>
									}
								/>

								<Route
									path='/askai'
									element={
										<div style={{ backgroundColor: '#f5f5f5', height: 'calc(100vh - 75px)' }}>
											<iframe
												src={
													'https://app.rapidcanvas.ai/dataapps/2a70ce71-8438-4a03-a645-d43cafc1b1bb/?dlId=CabotAskAIChatBot2'
												}
												title='RapidCanvas DataApp'
												style={{ width: '100%', height: '100%', border: 0 }}
												loading='lazy'
											/>
										</div>
									}
								/>
							</Routes>
						</Suspense>
					</Stack>
				</MemoryRouter>
			</ToastProvider>
		</ProtheusDataProvider>
	);
};

export default App;
