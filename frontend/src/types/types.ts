import { IUsedInProductComponent } from './entity';

export interface IOption {
	value: string;
	label: string;
}

export interface IPlot {
	x: string[];
	y: string[];
	tickVals: string[];
	tickText: string[];
}

export interface IPlotProductComponent {
	x: number[];
	y: number[];
	colors: string[];
	tickText: string[];
	usedInComponents: IUsedInProductComponent[];
}

export interface IComponentBreakdown {
	id: number;
	month: string;
	component: string;
	consumptionForecast: number;
}

export interface IComponentBreakdownPlot {
	name: string;
	color: string;
	x: string[];
	y: number[];
}

export interface DatasetNode {
	id: string;
	name: string;
	displayName: string;
	type: string;
	status: string;
}
