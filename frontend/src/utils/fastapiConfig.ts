import { ScheduleSite } from './scheduleLocation';

// Both sites are served by a single merged FastAPI app. The site is embedded in
// the API path, e.g. `/api/v1/schedule/nfld/finalize` or `/api/v1/schedule/wtby/finalize`.
//
// Local dev: hit the local FastAPI through the Vite proxy at /fastapi-local,
// which forwards to http://localhost:8000. The proxy strips the prefix so the
// backend sees /api/v1/... — matching the production endpoint shape.
const isLocalhost = window.location.hostname === 'localhost';
const isDev = import.meta.env.DEV;

export const FASTAPI_BASE_URL =
	isDev
		? '/fastapi-local'
		: (import.meta.env.VITE_API_URL as string | undefined) ||
		  `${isLocalhost ? 'https://app.rapidcanvas.ai' : window.location.origin}/fastapiapps/d7f3a4aa-6873-45a5-96fc-707cdd7e863c/cabot-fastapi-multiuser`;

export type FastapiSite = 'nfld' | 'wtby';

export function getFastapiSite(location: ScheduleSite | undefined): FastapiSite {
	if (location === ScheduleSite.Waterbury) {
		return 'wtby';
	}
	return 'nfld';
}
