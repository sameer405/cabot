import { Dayjs } from 'dayjs';

export interface IBasicFormParameters {
	run_name: string;
	merchantId: string;
	start_date: Dayjs;
	end_date: Dayjs;
	// website: string;
	// country_code: string;
}
