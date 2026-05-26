import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import _ from 'lodash';
import { ProjectRunEntryDto } from '@rapidcanvas/rc-api-core';
import { IOption } from '../types/types';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';

dayjs.extend(utc);
dayjs.extend(timezone);

const getSlug = () => {
	const slugFromParam = new URL(decodeURIComponent(window.location.href)).searchParams.get('slug');
	if (slugFromParam) return slugFromParam;
	return _.chain(window.location.href).split('/dataapps/').last().split('/').head().value();
};

const dateFormatPST = (timestamp: number) => {
	const utcDate = dayjs(timestamp);
	return utcDate.tz('America/Los_Angeles').format('YYYY-MM-DD HH:mm:ss');
};

const dateFormat = (date: number, isEpochMilliSec = true, dateFormat = 'YYYY-MM-DD HH:mm:ss') => {
	if (!isEpochMilliSec) {
		if (date && date !== 0) {
			return date < 631152000000
				? dayjs.unix(date).format(dateFormat)
				: dayjs.unix(date / 1000).format(dateFormat);
		}
		return 'N/A';
	}
	if (typeof date === 'string') {
		return date ? dayjs(date).format(dateFormat) : 'N/A';
	}
	return date && date !== 0 ? dayjs.unix(date / 1000).format(dateFormat) : 'N/A';
};

const TOKEN = 'token';

const redirectToLogin = () => {
	return;
	const url = `${
		window.location.hostname === 'localhost' ? 'https://test.dev.rapidcanvas.net' : window.location.origin
	}/auth/sign-in?dataappurl=${window.location.href}`;
	window.location.href = url;
};

const getToken = (): string | undefined => {
	const decodedUrl = decodeURIComponent(window.location.href);
	const searchParams = new URL(decodedUrl).searchParams;
	const tokenFromQueryParams = searchParams.get(TOKEN);

	if (tokenFromQueryParams) {
		return tokenFromQueryParams;
	}

	const token = localStorage.getItem(TOKEN);

	if (token) {
		return token;
	}
};

const splitArray = (data: any[], size: number): any[][] => {
	const chunks = [];
	for (let i = 0; i < data.length; i += size) {
		chunks.push(data.slice(i, i + size));
	}
	return chunks;
};

const capitalizeString = (str: string): string => {
	return str.charAt(0).toUpperCase() + str.slice(1);
};

const hexToBinary = (hexString: string) => {
	const hex = hexString.toString();
	let binaryString = '';
	for (let i = 0; i < hex.length; i += 2) {
		binaryString += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
	}
	return binaryString;
};

const transformEntriesToSelect = (entries: ProjectRunEntryDto[]): IOption[] => {
	return entries.map((entry) => ({ value: entry.id!, label: dateFormatPST(entry.created!) }));
};

const removeDuplicatesByKey = <T>(array: T[], key: keyof T): T[] => {
	// @ts-expect-error: fix
	return array
		.reduce((acc, current) => {
			const keyValue = current[key];
			if (!acc.has(keyValue)) {
				acc.set(keyValue, current);
			}
			return acc;
		}, new Map<any, T>())
		.values();
};

// Função para limpar valores básicos (apenas valores nulos/vazios)
const cleanBasicValue = (value: any): any => {
	if (value === null || value === undefined || value === '') {
		return '-'; // Changed from '' to '-' for display
	}
	const strValue = String(value).toLowerCase();
	if (strValue === 'nan' || strValue === 'nat' || strValue === 'na' || strValue === '<na>') {
		return '-'; // Changed from '' to '-' for display
	}
	return value; // Keeps original value otherwise
};

// Função para gerar arquivo Excel
const generateExcelFile = (data: any[], filename: string) => {
	try {
		// Limpar dados antes de gerar Excel
		const cleanedData = data.map((row) => {
			const cleanRow: any = {};
			Object.keys(row).forEach((key) => {
				cleanRow[key] = cleanBasicValue(row[key]);
			});
			return cleanRow;
		});

		// Criar planilha
		const worksheet = XLSX.utils.json_to_sheet(cleanedData);

		// Ajustar largura das colunas automaticamente
		const columnWidths = Object.keys(cleanedData[0] || {}).map((key) => ({
			wch: Math.max(key.length, 15),
		}));
		worksheet['!cols'] = columnWidths;

		// Criar workbook
		const workbook = XLSX.utils.book_new();
		XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');

		// Gerar arquivo
		XLSX.writeFile(workbook, `${filename}.xlsx`);
	} catch (error) {
		console.error('Erro ao gerar arquivo Excel:', error);
		throw new Error('Falha ao gerar arquivo Excel');
	}
};

// Função para gerar arquivo CSV
const generateCSVFile = (data: any[], filename: string) => {
	try {
		// Limpar dados antes de gerar CSV
		const cleanedData = data.map((row) => {
			const cleanRow: any = {};
			Object.keys(row).forEach((key) => {
				cleanRow[key] = cleanBasicValue(row[key]);
			});
			return cleanRow;
		});

		// Gerar CSV usando PapaParse
		const csv = Papa.unparse(cleanedData);

		// Criar blob e download
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const link = document.createElement('a');
		const url = URL.createObjectURL(blob);
		link.setAttribute('href', url);
		link.setAttribute('download', `${filename}.csv`);
		link.style.visibility = 'hidden';
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
	} catch (error) {
		console.error('Erro ao gerar arquivo CSV:', error);
		throw new Error('Falha ao gerar arquivo CSV');
	}
};

// Função principal para download de dataframes
const downloadDataframe = (data: any[], filename: string, format: 'xlsx' | 'csv') => {
	if (!data || data.length === 0) {
		console.error('Dados vazios para download');
		return;
	}

	try {
		if (format === 'xlsx') {
			generateExcelFile(data, filename);
		} else if (format === 'csv') {
			generateCSVFile(data, filename);
		}
	} catch (error) {
		console.error('Erro no download:', error);
		alert('Erro ao fazer download do arquivo. Tente novamente.');
	}
};

export {
	getSlug,
	redirectToLogin,
	getToken,
	dateFormat,
	dateFormatPST,
	splitArray,
	capitalizeString,
	hexToBinary,
	transformEntriesToSelect,
	removeDuplicatesByKey,
	cleanBasicValue,
	downloadDataframe,
};
