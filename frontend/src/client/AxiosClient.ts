import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import _ from 'lodash';

import {
	ArtifactsControllerApi,
	DataAppControllerApi,
	DfsRunConfigGroupControllerV2Api,
	PredictControllerApi,
	EntityControllerApi,
	ProjectRunControllerApi,
	FeatureControllerApi,
	ProjectControllerApi,
	ProjectControllerV2Api,
	ScenarioControllerApi,
	SecurityControllerApi,
} from '@rapidcanvas/rc-api-core';

const BASE_URL = `${window.location.origin}/api`;

const config = {
	baseURL: BASE_URL,
	headers: { 'Content-Type': 'application/json' },
	withCredentials: true,
};

interface IError {
	msg: string;
}

class AxiosClient {
	token!: string;
	ArtifactsControllerApi!: ArtifactsControllerApi;
	DataAppControllerApi!: DataAppControllerApi;
	ProjectRunControllerApi!: ProjectRunControllerApi;
	FeatureControllerApi!: FeatureControllerApi;
	ProjectControllerApi!: ProjectControllerApi;
	ProjectControllerV2Api!: ProjectControllerV2Api;
	ScenarioControllerApi!: ScenarioControllerApi;
	SecurityControllerApi!: SecurityControllerApi;
	EntityControllerApi!: EntityControllerApi;
	PredictControllerApi!: PredictControllerApi;
	DfsRunConfigGroupControllerV2Api!: DfsRunConfigGroupControllerV2Api;

	init = (token: string): void => {
		const client = axios.create(config);
		client.interceptors.request.use(this.requestInterceptor, this.rejectInterceptor);
		client.interceptors.response.use(this.responseInterceptor, this.rejectInterceptor);

		this.token = token;
		this.ArtifactsControllerApi = new ArtifactsControllerApi(undefined, BASE_URL, client);
		this.DataAppControllerApi = new DataAppControllerApi(undefined, BASE_URL, client);
		this.ProjectRunControllerApi = new ProjectRunControllerApi(undefined, BASE_URL, client);
		this.FeatureControllerApi = new FeatureControllerApi(undefined, BASE_URL, client);
		this.ProjectControllerApi = new ProjectControllerApi(undefined, BASE_URL, client);
		this.ProjectControllerV2Api = new ProjectControllerV2Api(undefined, BASE_URL, client);
		this.ScenarioControllerApi = new ScenarioControllerApi(undefined, BASE_URL, client);
		this.SecurityControllerApi = new SecurityControllerApi(undefined, BASE_URL, client);
		this.EntityControllerApi = new EntityControllerApi(undefined, BASE_URL, client);
		this.PredictControllerApi = new PredictControllerApi(undefined, BASE_URL, client);
		this.DfsRunConfigGroupControllerV2Api = new DfsRunConfigGroupControllerV2Api(undefined, BASE_URL, client);
	};

	responseInterceptor = (
		response: AxiosResponse<any, any>,
	): Promise<AxiosResponse<any, any>> | AxiosResponse<any, any> => {
		return response;
	};

	requestInterceptor = async (
		requestConfig: InternalAxiosRequestConfig<any>,
	): Promise<InternalAxiosRequestConfig<any>> => {
		if (_.isString(this.token)) {
			_.setWith(requestConfig, 'headers.Authorization', `Bearer ${this.token}`, Object);
		}
		return requestConfig;
	};

	/**
	 * Runs an API call and returns `response.data` (parity with other RapidCanvas apps).
	 * Second argument is reserved for shared helpers (e.g. global error UI); unused here.
	 */
	fetchResponse = async <T>(
		fn: () => Promise<AxiosResponse<T>>,
		_unusedShowErrorUi?: boolean,
	): Promise<T> => {
		const response = await fn();
		return response.data;
	};

	rejectInterceptor = ({ response, message }: AxiosError<IError>): Promise<never> => {
		if (response && response?.status > 500) {
			if (response?.data?.msg) {
				const modifiedResponse = {
					...response,
					data: {
						...response.data,
						msg: 'Oops, something went wrong. Please try again.',
					},
				};
				return Promise.reject({ response: modifiedResponse, message });
			} else {
				const modifiedMessage = 'Oops, something went wrong. Please try again.';
				return Promise.reject({ response, message: modifiedMessage });
			}
		}
		return Promise.reject({ response, message });
	};
}

export default AxiosClient;
