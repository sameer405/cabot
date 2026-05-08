export interface IProductEntity {
	id: number;
	COD_MTE_COMP: string;
	DATA_PEDIDO: string;
	QTDE_PEDIDA: string;
	VALOR_UNITARIO_R: string;
	base_date: string;
	_next_month: string;
}

export interface ISale {
	id: number;
	COD_MTE_COMP: string;
	MONTH: string;
	QTDE_PEDIDA: number;
}

export interface IUsedInProductComponent {
	name: string;
	qtySales: string;
	usedIn: string[];
}

export interface IProductComponent {
	id: number;
	COD_PRODUTO: string;
	COD_COMPONENTE: string;
	G1_QUANT: number;
}
