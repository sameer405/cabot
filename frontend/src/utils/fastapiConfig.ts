import { ScheduleSite } from './scheduleLocation';

// Both sites are served by a single merged FastAPI app. The site is embedded in
// the API path, e.g. `/api/v1/schedule/nfld/finalize` or `/api/v1/schedule/wtby/finalize`.
//
// `VITE_API_URL` is injected by `infra/deploy-frontend.sh` and points at the
// currently-deployed FastAPI (e.g. cabot-fastapi-multiuser). The hardcoded
// fallback keeps `yarn dev` against localhost working against the canonical app.
const isLocalhost = window.location.hostname === 'localhost';
const fastapiOrigin = isLocalhost ? 'https://app.rapidcanvas.ai' : window.location.origin;

export const FASTAPI_BASE_URL =
	import.meta.env.VITE_API_URL ||
	`${fastapiOrigin}/fastapiapps/d7f3a4aa-6873-45a5-96fc-707cdd7e863c/cabot-fastapi-multiuser`;

export type FastapiSite = 'nfld' | 'wtby';

export function getFastapiSite(location: ScheduleSite | undefined): FastapiSite {
	if (location === ScheduleSite.Waterbury) {
		return 'wtby';
	}
	return 'nfld';
}
