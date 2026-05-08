import React from 'react';
import { IStore } from '../types/store';
import { ProjectRunEntryDto } from '@rapidcanvas/rc-api-core';

export const AppStore = React.createContext<IStore>({
	user: {},
	setUser: () => {},
	isBasicUser: false,
	setIsBasicUser: () => {},
	dataApp: {},
	setDataApp: () => {},
	runEntries: [],
	setRunEntries: () => {},
	runEntrySelected: {},
	setRunEntrySelected: () => {},
	monthsToForecast: 7,
	setMonthsToForecast: () => {},
});

interface AppStoreProvider {
	children: React.ReactNode;
}

export function AppStoreProvider(props: AppStoreProvider) {
	const [user, setUser] = React.useState({});
	const [isBasicUser, setIsBasicUser] = React.useState(false);
	const [dataApp, setDataApp] = React.useState({});
	const [runEntries, setRunEntries] = React.useState<ProjectRunEntryDto[]>([]);
	const [runEntrySelected, setRunEntrySelected] = React.useState<ProjectRunEntryDto>({});
	const [monthsToForecast, setMonthsToForecast] = React.useState<number>(7);

	const contextValue = React.useMemo(() => {
		return {
			user,
			setUser,
			isBasicUser,
			setIsBasicUser,
			dataApp,
			setDataApp,
			runEntries,
			setRunEntries,
			runEntrySelected,
			setRunEntrySelected,
			monthsToForecast,
			setMonthsToForecast,
		};
	}, [
		user,
		setUser,
		isBasicUser,
		setIsBasicUser,
		dataApp,
		setDataApp,
		runEntries,
		setRunEntries,
		runEntrySelected,
		setRunEntrySelected,
		monthsToForecast,
		setMonthsToForecast,
	]);

	return <AppStore.Provider value={contextValue}>{props.children}</AppStore.Provider>;
}
