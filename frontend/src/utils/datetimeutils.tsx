import moment, { Moment } from 'moment';

export const extractUniqueAvailableMonths = (baseDates: Moment[]) => {
	const firstMonth = moment.min(baseDates);
	const lastMonth = moment.max(baseDates);

	const availableMonths = [];
	for (let month = firstMonth.clone(); month.isSameOrBefore(lastMonth, 'month'); month.add(1, 'month')) {
		availableMonths.push(month);
	}
	return availableMonths;
};
