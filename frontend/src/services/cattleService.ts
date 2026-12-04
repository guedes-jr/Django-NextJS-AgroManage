import { translateMessage, type AppLanguage } from "@/lib/localeMessages";
import apiClient from "./api";

export type CattleAnimal = {
  cattle_purpose?: string; id: string; farm: string; farm_name: string; identifier: string; name?: string; gender: "M" | "F";
  origin?: "" | "born" | "purchased"; purchase_value?: string | null; supplier?: string;
  coat_color?: string; birth_weight_kg?: string | null; genealogical_registration?: string; dairy_aptitude?: boolean; beef_aptitude?: boolean; embryo_role?: string; historical_birth_count?: number; historical_last_birth_date?: string | null;
  birth_count?: number; last_mating_date?: string | null; expected_birth_date?: string | null; gestation_days?: number | null;
  category: string; breed_name?: string; batch?: string | null; batch_code?: string;
  status: string; reproductive_status: string; birth_date?: string | null; entry_date?: string | null;
  is_lactating: boolean; is_castrated: boolean; weaning_date: string | null; management_group: string;
  milk_withdrawal_until: string | null; meat_withdrawal_until: string | null;
  sire_identifier?: string | null; dam_identifier?: string | null; sire_name?: string; dam_name?: string; current_weight_kg?: string | null; initial_weight_kg?: string | null; notes: string;
};
export type CattleBatchResult = { daily_weight_gain: string | null; batch_code: string; initial_head: number; sold_head: number; deaths: number; remaining_head: number; mortality_percent: string | null; acquisition: string; operational_cost: string; additional_cost: string; total_cost: string; gross_revenue: string; deductions: string; net_revenue: string; result: string; margin_percent: string | null; cost_per_sold_head: string | null; result_per_sold_head: string | null; carcass_arrobas: string | null; cost_per_arroba: string | null; carcass_estimated: boolean; entries: { id: string; date: string; description: string; amount: string | null; source: string }[]; weight_intervals: { start: string; end: string; days: number; gmd: string }[]; warnings: string[] };
export type CattleBatch = {
  cattle_purpose?: string; id: string; farm_id: string; farm_name: string; batch_code: string; name: string;
  category: string; phase: string; quantity: number; status: string; gender: string;
  operations?: { age_days: number | null; last_weighing_date: string | null; identified_animals: number; pastures: { name: string; entry_date: string; days: number }[] };
  avg_weight_kg: string | null; entry_date: string; origin: string; notes: string;
};
export type CattlePasture = { id: string; farm: string; farm_name: string; name: string; area_ha: string; notes: string; max_stocking_ua_ha: string | null; availability: string; availability_reason: string; occupancy: { heads: number; missing_weight_heads: number; live_weight_kg: string; stocking_ua_ha: string | null; capacity_percent: string | null; occupied_days: number | null; empty_days: number | null; last_exit_date: string | null; state: string } };
export type CattleGrazing = { id: string; pasture: string; pasture_name: string; batch: string; batch_code: string; quantity: number; entry_date: string; exit_date: string | null; notes: string };
export type CattleMilk = { id: string; animal: string; identifier: string; farm_name: string; date: string; session: string; liters: string; discarded_liters: string; discard_reason: string; notes: string };
export type CattleManagement = {
  id: string; farm: string; farm_name: string; kind: "weighing" | "sanitary" | "castration"; date: string; description: string;
  inventory_lot?: string | null; inventory_quantity_per_animal?: string | null; inventory_movement?: string | null; inventory_cost_snapshot?: string | null;
  responsible: string; treatment_type: string; cost_per_animal: string; next_procedure_date: string | null;
  milk_withdrawal_until: string | null; meat_withdrawal_until: string | null; notes: string;
  status: "draft" | "confirmed" | "cancelled"; confirmed_at: string | null; cancellation_reason: string;
  follow_up_status: string; follow_up_execution: string | null; follow_up_note: string;
  entries: { animal: string; identifier: string; weight_kg: string | null }[];
};
export type CattleFeed = { id: string; lote_codigo?: string; animais_identificadores: string[]; item_nome: string; data_inicio: string; data_fim: string; quantidade: string; custo_total?: string };
export type CattleStockItem = { id: string; nome: string; estoque_atual: string; categoria: string; especie_animal: string; segmento?: string; unidade_medida: string };
export type DairyStockAlert = Pick<CattleStockItem, "id" | "nome" | "estoque_atual"> & { estoque_minimo: string; unidade_display: string };
export type CattleHistory = { type: string; date: string | null; title: string; subtitle: string; details?: { weight_kg?: number } };
export type CattleOverview = {
  total_head: number; identified_animals: number; active_batches: number; pregnant_females: number;
  lactating_females: number; average_identified_weight: string | null; milk_produced_month: string;
  milk_discarded_month: string; milk_usable_month: string; pasture_area_ha: string;
  categories: { category: string; quantity: number }[];
  agenda: { date: string; title: string; kind: string }[];
};
export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };
export type CattleResource = "animals" | "batches" | "pastures" | "grazings" | "milk" | "feed" | "managements";
export type CattleFilters = Record<string, string | number>;

export type CattleAgendaEvent = { id: string; source_id: string; date: string; title: string; kind: "birth" | "diagnosis" | "sanitary" | "dry_off" | "protocol"; animal: string | null; farm: string; farm_name: string; period: string; protocol_run?: string };
export type CattleTroughReading = { id: string; batch: string; batch_code: string; farm_name: string; formula: string | null; formula_name: string; date: string; session: string; score: number; remaining_kg: string | null; head_count: number; notes: string; recorded_by: string };
export type CattleGenealogy = { ancestors: { id: string; identifier: string; relation: string; level: number; repeated: boolean }[]; children: { id: string; identifier: string; birth_date: string | null; current_weight_kg: string | null; status: string }[]; children_count: number; depth: number; notice: string };

const base = "/livestock/cattle";
export const cattleService = {
  registerDairyInsemination: async (id: string, farm: string, values: Record<string, string>) => {
    const scope = { production: "dairy", farm };
    const url = `${base}/animals/${id}`;
    const { data: context } = await apiClient.get<{animal:{version:string}}>(`${url}/mobile-mating/`, { params: scope });
    const { data: review } = await apiClient.post<{preview_token:string}>(`${url}/register-mating/`, {
      expected_farm: farm, animal_version: context.animal.version, mating_date: values.mating_date,
      mating_type: values.mating_type, resolve_iatf: true,
      ...(values.semen_lot
        ? { semen_lot: values.semen_lot, semen_quantity: values.semen_quantity }
        : { sire_info: values.sire_info, ...(values.semen_dose_cost ? { semen_dose_cost: values.semen_dose_cost } : {}) }),
      ...(values.inseminator?.trim() ? { inseminator: values.inseminator.trim() } : {}),
    }, { params: {...scope, view:"mobile-preview"} });
    return (await apiClient.post(`${url}/register-mating/`, {preview_token:review.preview_token},
      { params: {...scope, view:"mobile-confirm"} })).data;
  },
  reviewDairyGroupEvent: async (data: {farm:string; animals:string[]; operation:string; date:string; sire_info:string; notes:string;
    semen_lot?:string;semen_quantity?:string;
    calvings?:{animal:string;outcome:string;calf_identifier:string;calf_gender:string|null}[]}) =>
    (await apiClient.post<{preview_token:string; animals:{id:string;identifier:string}[]}>(`${base}/animals/dairy-group-events/`, data)).data,
  confirmDairyGroupEvent: async (preview_token:string) =>
    (await apiClient.post<{count:number}>(`${base}/animals/dairy-group-events/`, {preview_token})).data,
  dairyStockAlerts: async (signal?: AbortSignal, scope: "dairy-reproduction" | "dairy-operations" = "dairy-reproduction") => (await apiClient.get<Page<DairyStockAlert>>("/inventory/items/", {
    params: { view: "operational", scope, status: "baixo", page_size: 5 }, signal,
  })).data,
  reviewDairyDiagnosis: async (data: { farm: string; animals: string[]; diagnosis_date: string; result: string }) =>
    (await apiClient.post<{ preview_token: string; animals: { id: string; identifier: string }[] }>(`${base}/animals/dairy-group-diagnosis/`, data)).data,
  confirmDairyDiagnosis: async (preview_token: string) =>
    (await apiClient.post<{ count: number }>(`${base}/animals/dairy-group-diagnosis/`, { preview_token })).data,
  batchResult: async (id: string, yieldPercent?: string) => (await apiClient.get<CattleBatchResult>(`${base}/batches/${id}/economic-result/`, { params: yieldPercent ? { yield_percent: yieldPercent } : {} })).data,
  reproductionSummary: async (params: CattleFilters, signal?: AbortSignal) => (await apiClient.get<Record<string, number>>(`${base}/animals/reproduction-summary/`, { params, signal })).data,
  troughReadings: async (params: CattleFilters, signal?: AbortSignal) => (await apiClient.get<Page<CattleTroughReading>>(`${base}/trough-readings/`, { params: { page_size: 10, ...params }, signal })).data,
  recordTroughReading: async (data: Record<string, unknown>) => (await apiClient.post<CattleTroughReading>(`${base}/trough-readings/`, data)).data,
  agenda: async (params: CattleFilters, signal?: AbortSignal) => (await apiClient.get<Page<CattleAgendaEvent>>(`${base}/agenda/`, { params, signal })).data,
  categoryCounts: async (params: CattleFilters, signal?: AbortSignal) => (await apiClient.get<Record<"all" | "cows" | "heifers" | "calves" | "bulls", number>>(`${base}/animals/category-counts/`, { params, signal })).data,
  animal: async (id: string, params?: CattleFilters, signal?: AbortSignal) =>
    (await apiClient.get<CattleAnimal>(`${base}/animals/${id}/`, { params, signal })).data,
  genealogy: async (id: string, signal?: AbortSignal) => (await apiClient.get<CattleGenealogy>(`${base}/animals/${id}/genealogy/`, { signal })).data,

  stockItems: async () => {
    const { data } = await apiClient.get<CattleStockItem[]>("/inventory/items/all_items/");
    return data;
  },
  all: async <T>(resource: CattleResource, filters: CattleFilters = {}, signal?: AbortSignal) => {
    const records: T[] = [];
    let page = 1;
    let more = true;
    while (more) {
      const { data } = await apiClient.get<Page<T>>(`${base}/${resource}/`, { params: { ...filters, page, page_size: 100 }, signal });
      records.push(...data.results);
      more = Boolean(data.next);
      page += 1;
    }
    return records;
  },
  overview: async (signal?: AbortSignal, farm?: string, production?: string) => (await apiClient.get<CattleOverview>(`${base}/overview/`, { signal, params: { ...(farm ? { farm } : {}), ...(production ? { production } : {}) } })).data,
  list: async <T>(resource: CattleResource, params: CattleFilters = {}, signal?: AbortSignal) =>
    (await apiClient.get<Page<T>>(`${base}/${resource}/`, { params: { page_size: 30, ...params }, signal })).data,
  farms: async (signal?: AbortSignal) => {
    const farms: { id: string; name: string }[] = [];
    let page = 1;
    let more = true;
    while (more) {
      const { data } = await apiClient.get<Page<{ id: string; name: string }>>("/farms/", { params: { page, page_size: 100 }, signal });
      farms.push(...data.results);
      more = Boolean(data.next);
      page += 1;
    }
    return farms;
  },
  /** The organization's own farm (dairy has no subdivisions: every record goes to it). */
  organizationFarm: async (signal?: AbortSignal) => (await apiClient.get<{ id: string; name: string; milk_tank: string | null }>("/farms/organization/", { signal })).data,
  create: async (resource: CattleResource, data: Record<string, unknown>) => (await apiClient.post(`${base}/${resource}/`, data)).data,
  update: async (resource: CattleResource, id: string, data: Record<string, unknown>) => (await apiClient.patch(`${base}/${resource}/${id}/`, data)).data,
  action: async (resource: "animals" | "batches" | "grazings" | "managements", id: string, action: string, data: Record<string, unknown>, params?: CattleFilters) =>
    (await apiClient.post(`${base}/${resource}/${id}/${action}/`, data, { params })).data,
  history: async (id: string, signal?: AbortSignal) => (await apiClient.get<CattleHistory[]>(`${base}/animals/${id}/full-history/`, { signal })).data,
  sales: async (signal?: AbortSignal, farm?: string, production?: string) => (await apiClient.get<{ id: string; date: string; batch_code: string; quantity: number; amount: string; buyer: string }[]>(`${base}/batches/sales/`, { signal, params: { ...(farm ? { farm } : {}), ...(production ? { production } : {}) } })).data,
};

export function cattleError(error: unknown, language: AppLanguage = "pt-BR"): string {
  const body = typeof error === "object" && error && "response" in error
    ? (error as { response?: { data?: unknown } }).response?.data : null;
  const messages = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.flatMap(messages);
    if (value && typeof value === "object") return Object.values(value).flatMap(messages);
    return [];
  };
  return messages(body).join(" ") || translateMessage(language, "workspace.couldNotCompleteTheOperationTryAgain");
}

/** Monthly milk closing (backend apps/livestock/milk_closing.py). */
export type MilkClosingIndicators = { volume_liters: string; produced_liters: string; discarded_liters: string; revenue: string; feed_cost: string; feed_cost_per_liter: string | null };
export type MilkClosing = {
  id: string | null; status: "not_started" | "open" | "review" | "closed"; status_display: string; version: number;
  closed_at?: string | null; closed_by?: string | null; competence: string; farm: { id: string; name: string };
  indicators: MilkClosingIndicators; computed: { volume_liters: string; revenue: string; feed_cost: string };
  pending: { code: string; count: number; message: string }[]; missing_days: string[]; rules: string[];
  adjustments: { id: string; indicator: "volume" | "revenue" | "feed_cost"; indicator_display: string; amount: string; justification: string; created_by: string; created_at: string }[];
  history: { version: number; closed_at: string | null; closed_by: string | null; reopened_at: string; reopened_by: string; reopen_reason: string; indicators: MilkClosingIndicators | null }[];
  sources: {
    production: { date: string; liters: string; discarded: string; sources: string[] }[];
    revenue: { id: string; date: string; liters: string; unit_price: string | null; amount: string | null; buyer: string; document: string }[];
    feed: { id: string; date: string; description: string; amount: string | null }[];
  };
};
export const milkClosingService = {
  preview: async (month: string, farm: string, signal?: AbortSignal) =>
    (await apiClient.get<MilkClosing>("/livestock/milk-closings/", { params: { month, farm }, signal })).data,
  open: async (month: string, farm: string) => (await apiClient.post<MilkClosing>("/livestock/milk-closings/", { month, farm })).data,
  action: async (id: string, action: "review" | "close" | "reopen" | "adjustments" | "remove-adjustment", body: Record<string, unknown> = {}) =>
    (await apiClient.post<MilkClosing>(`/livestock/milk-closings/${id}/${action}/`, body)).data,
};

