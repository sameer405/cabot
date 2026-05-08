import React, { createContext, useContext, useState, ReactNode } from 'react';

interface ProtheusDataItem {
	Filial: string;
	Emissao: string;
	UnidReq: string;
	CodComp: string;
	Produto: string;
	Local: string;
	Quant: number;
	CC: string;
	DatPRF: string;
	DatEmbarque: string;
	Forn: string;
	Fabr: string;
	Moeda: string;
	Preco_Unit: number;
	'Min Order Value Warning': boolean;
}

interface ProtheusDataContextType {
	// Dados do Protheus
	protheusData: ProtheusDataItem[] | null;

	// Estados
	isLoading: boolean;
	hasData: boolean;

	// Ações
	updateProtheusData: (data: ProtheusDataItem[]) => void;
	clearProtheusData: () => void;
	setLoading: (loading: boolean) => void;
}

const ProtheusDataContext = createContext<ProtheusDataContextType | undefined>(undefined);

interface ProtheusDataProviderProps {
	children: ReactNode;
}

export const ProtheusDataProvider: React.FC<ProtheusDataProviderProps> = ({ children }) => {
	const [protheusData, setProtheusData] = useState<ProtheusDataItem[] | null>(null);
	const [isLoading, setIsLoading] = useState(false);

	const updateProtheusData = (data: ProtheusDataItem[]) => {
		setProtheusData(data);
		setIsLoading(false);
	};

	const clearProtheusData = () => {
		setProtheusData(null);
		setIsLoading(false);
	};

	const setLoading = (loading: boolean) => {
		setIsLoading(loading);
	};

	const value: ProtheusDataContextType = {
		protheusData,
		isLoading,
		hasData: !!protheusData && protheusData.length > 0,
		updateProtheusData,
		clearProtheusData,
		setLoading,
	};

	return <ProtheusDataContext.Provider value={value}>{children}</ProtheusDataContext.Provider>;
};

export const useProtheusData = (): ProtheusDataContextType => {
	const context = useContext(ProtheusDataContext);
	if (context === undefined) {
		throw new Error('useProtheusData deve ser usado dentro de um ProtheusDataProvider');
	}
	return context;
};

export default ProtheusDataContext;
