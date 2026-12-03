import api from './api';
import type { Page } from './cattleService';

export const dairySaleReasons = ['normal', 'cull', 'low_production', 'health', 'reproductive', 'surplus', 'age', 'other'] as const;
export type DairySaleReason = typeof dairySaleReasons[number];
export type DairySale = {
  id: string; date: string; animal: string; identifier: string; name: string; farm: string; farm_name: string;
  lot: string; category: string; reason: string; buyer: string; weight_kg: string | null; amount: string; notes: string;
};
export type DairySalesPage = Page<DairySale> & {
  totals: { animals: number; value: string; average: string | null; month: string; filtered_value: string };
};
export type DairySaleCommand = {
  animals: string[]; date: string; buyer: string; reason: DairySaleReason; reason_other: string; amount: string; notes: string; request_key: string;
};
const path = '/livestock/cattle/dairy-sales/';
export const dairySalesService = {
  list: async (params: { farm?: string; search?: string; page: number; page_size: number }, signal?: AbortSignal) =>
    (await api.get<DairySalesPage>(path, { params, signal })).data,
  sell: async (command: DairySaleCommand) => (await api.post<{ animals: number; amount: string; replayed: boolean }>(path, command)).data,
  remove: async (id: string) => (await api.delete(`${path}${id}/`)).data,
};
