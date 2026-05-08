import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import Papa from 'papaparse';
import { useLocation } from 'react-router-dom';

import api from '../client';
import { QueueMO } from '../pages/CHMScheduleApp/types';
import { queueMOsToCsvData } from '../pages/CHMScheduleApp/utils';
import { useStore } from '../store';
import { FASTAPI_BASE_URL, getFastapiSite } from '../utils/fastapiConfig';
import { getToken } from '../utils/helpers';
import { applyLocationToScheduleDataPath, getScheduleLocationFromPathname } from '../utils/scheduleDataPaths';
import { IDataAppDetails, QUERY_KEY_DATAAPP_BY_SLUG } from './useDataAppBySlug';
import { QUERY_KEY_UNSCHEDULED_MOS } from './useUnscheduledMos';

export interface AbandonMosPayload {
	selectedMoIds: string[];
	queueMOs: QueueMO[];
	reason?: string;
	abandonedBy?: string;
}

interface AbandonMosMutationResult {
	updatedQueueMOs: QueueMO[];
}

interface AbandonMoMetadata {
	sku?: string;
	ordered_qty?: number;
	style?: string;
}

const normalizeMoNumber = (mo: QueueMO): number | string => {
	const rawValue = String(mo.originalMo || mo.id || '').trim();
	if (!rawValue) return mo.id;

	if (/^MO/i.test(rawValue)) {
		return rawValue;
	}

	if (/^\d+$/.test(rawValue)) {
		return Number(rawValue);
	}

	const idMatch = mo.id.match(/^MO(\d+)/i);
	if (idMatch?.[1]) {
		return Number(idMatch[1]);
	}

	return rawValue;
};

const buildMoMetadata = (mo: QueueMO): AbandonMoMetadata => {
	const metadata: AbandonMoMetadata = {};

	if (mo.sku) {
		metadata.sku = mo.sku;
	}
	if (Number.isFinite(mo.quantity)) {
		metadata.ordered_qty = mo.quantity;
	}
	if (mo.style) {
		metadata.style = mo.style;
	}

	return metadata;
};

const useAbandonMos = () => {
	const queryClient = useQueryClient();
	const { pathname } = useLocation();
	const scheduleLocation = getScheduleLocationFromPathname(pathname);
	const { user } = useStore();

	return useMutation({
		mutationKey: ['abandon-mos'],
		mutationFn: async (payload: AbandonMosPayload): Promise<AbandonMosMutationResult> => {
			const selectedSet = new Set(payload.selectedMoIds);
			const selectedMos = payload.queueMOs.filter((mo) => selectedSet.has(mo.id));

			if (selectedMos.length === 0) {
				return { updatedQueueMOs: payload.queueMOs };
			}

			const site = getFastapiSite(scheduleLocation);
			const abandonedBy = payload.abandonedBy || user?.userEmail || 'unknown';
			const reason = payload.reason || 'Abandoned from schedule app';
			const token = getToken();

			await axios.post(
				`${FASTAPI_BASE_URL}/api/v1/mo/abandon`,
				{
					mo_numbers: selectedMos.map(normalizeMoNumber),
					reason,
					abandoned_by: abandonedBy,
					site,
					mo_metadata: selectedMos.map(buildMoMetadata),
				},
				{
					headers: {
						'Content-Type': 'application/json',
						...(token ? { Authorization: `Bearer ${token}` } : {}),
					},
				},
			);

			const updatedQueueMOs = payload.queueMOs.filter((mo) => !selectedSet.has(mo.id));
			const csvRows = queueMOsToCsvData(updatedQueueMOs);
			const csvContent = Papa.unparse(csvRows, {
				header: true,
				skipEmptyLines: true,
			});

			const dataAppDetails = queryClient.getQueryData<IDataAppDetails>([QUERY_KEY_DATAAPP_BY_SLUG]);
			const unscheduledMoPath = applyLocationToScheduleDataPath(
				dataAppDetails?.unscheduledMosPath ?? 'current_schedule/df_unscheduled_mo.csv',
				scheduleLocation,
			)!;
			const unscheduledMosTempPath = applyLocationToScheduleDataPath(
				'current_schedule/df_unscheduled_mos_temp.csv',
				scheduleLocation,
			)!;

			const [unscheduledUploadResponse, unscheduledTempUploadResponse] = await Promise.all([
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMoPath),
				api.ArtifactsControllerApi.getUploadSignedUrl3(unscheduledMosTempPath),
			]);

			if (!unscheduledUploadResponse.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs');
			}
			if (!unscheduledTempUploadResponse.data?.signedUrl) {
				throw new Error('No signed URL returned from the API for unscheduled MOs temp file');
			}

			await Promise.all([
				axios.put(unscheduledUploadResponse.data.signedUrl, csvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...unscheduledUploadResponse.data.headers,
					},
				}),
				axios.put(unscheduledTempUploadResponse.data.signedUrl, csvContent, {
					headers: {
						'Content-Type': 'text/csv',
						...unscheduledTempUploadResponse.data.headers,
					},
				}),
			]);

			return { updatedQueueMOs };
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: [QUERY_KEY_UNSCHEDULED_MOS] });
		},
	});
};

export default useAbandonMos;
