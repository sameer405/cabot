import { ScheduleSite } from './scheduleLocation';

export const MAX_AMOUNT_ROWS = 100000;

export const SEQUENCE_COLORS = ['#004000', '#006000', '#008000', '#00A000'];

// RapidCanvas brand colors
export const RC_ORANGE = '#FF6A00'; // primary action orange
export const RC_ORANGE_DARK = '#E65F00';

export const HEADER_TABS = [
	{
		name: 'Northfield',
		linkTo: ScheduleSite.Northfield,
	},
	{
		name: 'Waterbury',
		linkTo: ScheduleSite.Waterbury,
	},
	{
		name: 'Ask AI',
		linkTo: 'askai',
	},
];

// Schedule Datasets
export const SCHEDULE_DATASETS = {
	SCHEDULE: {
		name: 'df_schedule',
		entityId: '84bfbd3c-b808-425b-9a46-c3b58fe560ab',
		description: 'Schedule data for schedule page',
	},
	MACHINE: {
		name: 'df_machine',
		entityId: '73685cf1-f720-4e10-9a9c-1b0b344e5e99',
		description: 'Machine data for schedule page',
	},
};

// Product View Datasets
export const PRODUCT_VIEW_DATASETS = {
	CANVAS_DATASET: {
		name: 'Canvas Dataset',
		entityId: '20b9934b-72b1-402b-a995-49c51c8a2edd',
		description: 'Main canvas dataset for product view',
	},
	PORTAL_SALES: {
		name: 'Portal Sales',
		entityId: 'f61e3d1d-9a8e-481e-8967-0d66b34bcc98',
		description: 'Portal sales data',
	},
	PRODUCT_COMPONENTS: {
		name: 'Product Components',
		entityId: '9c03c4f7-ded2-44d9-beb5-30a53705efbd',
		description: 'Product components mapping',
	},
	PRODUCTOS: {
		name: 'Productos',
		entityId: 'produtos_anonymized',
		description: 'Products data',
	},
	PRODUCTO_FORNECEDOR: {
		name: 'Producto Fornecedor',
		entityId: 'produto_fornecedor_anonymized',
		description: 'Product supplier data',
	},
	LT_RT: {
		name: 'LT RT',
		entityId: '806ac63f-ee78-42f1-84e9-61a12cd8e98b',
		description: 'Lead time and review time data',
	},
};

// Component View Datasets
export const COMPONENT_VIEW_DATASETS = {
	COMPONENT_ENTITY: {
		name: 'Component Entity',
		entityId: 'multihorizon_components_anonymized',
		description: 'Component entity data',
	},
	MULTIHORIZON_COMPONENTS_ABCXYZ: {
		name: 'Multihorizon Components ABCXYZ',
		entityId: 'multihorizon_components_abcxyz_anonymized',
		description: 'ABCXYZ classification for components',
	},
	MULTIHORIZON_PRODUCTS_ABCXYZ: {
		name: 'Multihorizon Products ABCXYZ',
		entityId: 'multihorizon_products_abcxyz_anonymized',
		description: 'ABCXYZ classification for products',
	},
	MONTHLY_PORTALVENDAS_COMPONENTS: {
		name: 'Monthly Portal Vendas Components',
		entityId: 'monthly_portalvendas_components',
		description: 'Monthly sales portal components data',
	},
	PEDIDOS_PENDENTES: {
		name: 'Pedidos Pendentes',
		entityId: 'pedidos_pendentes_updated_anonymized',
		description: 'Pending orders data',
	},
	HISTORICO_PEDIDOS: {
		name: 'Histórico Pedidos',
		entityId: '574607c3-8c46-4a1a-8dc6-791ea9925aa1',
		description: 'Order history data',
	},
	FATURAMENTO_MINIMO: {
		name: 'Faturamento Mínimo',
		entityId: 'faturamento_minimo_anonymized',
		description: 'Minimum billing data',
	},
	MAIN: {
		name: 'Main',
		entityId: '072d2070-d8ac-4683-842d-18c18c87a4fc',
		description: 'Main dataset',
	},
};

// Scenario ID used across the application
export const DEFAULT_SCENARIO_ID = 'e3f9fde8-4093-4ac2-ab9b-6763250e70c3';

// Overview page datasets — Overview page is unrouted dead code in this branch
// (it stays only because useCapacity/useOrders are kept around). Empty entity IDs
// are intentional: if the page is ever re-enabled, replace these with real IDs.
export const OVERVIEW_DATASETS = {
	CAPACITY: { entityId: '', name: 'Capacity', description: '' },
	ORDERS: { entityId: '', name: 'Orders', description: '' },
};

// ────────────────────────────────────────────────────────────────────────────
// Multi-user planner identity
// ────────────────────────────────────────────────────────────────────────────
//
// Three planner identities — selected once on app start, persisted in
// localStorage, and used to (a) restrict drag/drop in Edit Mode, (b) namespace
// the saved edited draft, and (c) drive the machine_id_list sent on Finalize.
//
// NOT a security boundary — see docs/multi_user_edit_plan_20260526.md §9.5.

export type PlannerIdentity = 'kari' | 'mark' | 'other';

export const PLANNER_IDENTITY_STORAGE_KEY = 'cabot.chm.plannerIdentity';

export const PLANNER_IDENTITY_LABEL: Record<PlannerIdentity, string> = {
	kari: 'Kari',
	mark: 'Mark',
	other: 'Other',
};

// NFLD machine ownership by machine_id prefix.
// Initial defaults: Kari owns A–C, Mark owns D–Z.
// To change ownership, update these regexes only — the rest of the app reads them.
export const NFLD_PLANNER_PREFIX: Record<'kari' | 'mark', RegExp> = {
	kari: /^[A-C]/,
	mark: /^[D-Z]/,
};

// Identities that may edit WTBY. Kari owns all of WTBY; Mark and Other are read-only.
export const WTBY_EDITABLE_BY: readonly PlannerIdentity[] = ['kari'] as const;
