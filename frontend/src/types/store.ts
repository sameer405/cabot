import React from 'react';
import { ProjectRunEntryDto } from '@rapidcanvas/rc-api-core';

export interface IDataApp {
	projectId?: string;
	scenarioId?: string;
	projectRunId?: string;
}

export interface IStore {
	user: { userEmail?: string; roleName?: string };
	setUser: React.Dispatch<React.SetStateAction<{ userEmail?: string; roleName?: string }>>;
	isBasicUser: boolean;
	setIsBasicUser: React.Dispatch<React.SetStateAction<boolean>>;
	dataApp: IDataApp;
	setDataApp: React.Dispatch<React.SetStateAction<IDataApp>>;
	runEntries: ProjectRunEntryDto[];
	setRunEntries: React.Dispatch<React.SetStateAction<ProjectRunEntryDto[]>>;
	runEntrySelected: ProjectRunEntryDto;
	setRunEntrySelected: React.Dispatch<React.SetStateAction<ProjectRunEntryDto>>;
	monthsToForecast: number;
	setMonthsToForecast: React.Dispatch<React.SetStateAction<number>>;
}
