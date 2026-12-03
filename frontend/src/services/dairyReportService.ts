import api from "./api";

export const dairyReportTabs = ["resumo", "indicadores", "custo", "vacas", "reproducao", "leite", "tanque", "alimentacao", "rebanho", "medicamentos"] as const;
export type DairyReportTab = typeof dairyReportTabs[number];
export type DairyReportPeriod = "30" | "90" | "365" | "all";
export type DairyReportQuery = { farm?: string; period: DairyReportPeriod; search?: string; filter?: string; order?: string; page?: number };

type Num = string | null;
export type DairyReportHeader = { animals: number; lactating: number; pregnant: number; cows: number; pregnant_cows: number; pregnancy_rate: Num; period: { start: string | null; end: string; days: number | null } };
export type DairyMonth = { month: string; inseminations: number; pregnancies: number; births: number };
export type DairyMoney = { revenue: string; sold_liters: string; deliveries: number; average_price: Num; feed_cost: string; feed_kg: string; reproduction_cost: string; reproduction_entries: number; medicine_cost: string; margin: string; missing_cost_count: number };
export type DairyIndicator = { key: string; value: Num; unit: string; target: string | null; status: "good" | "attention" | "follow" | "no_data" };
export type DairyCowRow = { id: string; identifier: string; name: string; category: string; situation: string; lactating: boolean; reproductive_status: string; expected_birth: string | null; gestation_days: number | null; age: { years: number; months: number } | null; on_farm: { years: number; months: number } | null; calvings: number; dim: number | null; milk_today: Num; open_days: number | null; inseminations: number | null; batch: string; breed: string };
export type DairyNamed = { name: string; count: number; value?: string };

export type DairyReport = { tab: DairyReportTab; header: DairyReportHeader } & Partial<{
  composition: { key: string; count: number }[]; monthly: DairyMonth[];
  reproduction: { inseminations: number; confirmed: number; empty: number; births: number; losses: number; dry_offs: number };
  money: DairyMoney; attention: { overdue: number }; herd: { cows: number; heifers: number };
  tiles: Record<string, string | number | null>; quick: DairyIndicator[];
  sections: { key: string; rows: DairyIndicator[] }[]; lactation_phases: { phase: string; cows: number; share: Num; milk: Num }[]; over_305: number;
  period_days: number; liters: string; cost_per_liter: Num; cost_per_kg: Num; price: Num; profit_per_liter: Num;
  rows: { key: string; value: string; per_liter: Num }[] | DairyMilkRow[]; can_calculate: boolean;
  count: number; page: number; next: boolean; results: DairyCowRow[] | DairyAnimalRow[];
  progress: Record<string, number>; sires: DairyNamed[]; procedures: DairyNamed[];
  expected_births: { id: string; identifier: string; name: string; date: string; days: number }[];
  day: string; top: DairyMilkRow[]; reconciliation: Record<string, string>; has_evening: boolean;
  per_delivery: { date: string; liters: string }[];
  quality: { date: string; tank: string; scc: number | null; tbc: number | null; fat: Num; protein: Num; temperature: Num; antibiotics: string }[];
  deliveries: { date: string; buyer: string; liters: string; price: Num; amount: Num }[];
  by_feed: { name: string; kg: string; cost: string }[]; by_target: { target: string; feeds: { name: string; kg: string }[] }[];
  restock: { name: string; stock: string; minimum: string; unit: string }[];
  by_batch: DairyNamed[]; by_breed: DairyNamed[];
  by_medicine: { name: string; value: string }[]; result: Record<string, string>;
  stock: { name: string; stock: string; unit: string; minimum: string; low: boolean }[];
  movements: { date: string; item: string; kind: string; quantity: string; unit: string; value: string }[];
  monthly_costs: Record<string, string>;
}>;
export type DairyMilkRow = { id: string; identifier: string; name: string; morning: string; afternoon: string; evening: string; discarded: string; total: string };
export type DairyAnimalRow = { id: string; category: string; identifier: string; name: string; breed: string; batch: string; situation: string };
export type DairyMilkCosts = { labor: string; energy: string; veterinary: string; maintenance: string; other: string };

const base = "/livestock/cattle/dairy-reports";
export const dairyReportService = {
  get: async (tab: DairyReportTab, query: DairyReportQuery, signal?: AbortSignal) =>
    (await api.get<DairyReport>(`${base}/${tab}/`, { params: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== "")), signal })).data,
  saveCosts: async (values: DairyMilkCosts & { farm?: string | null }) => (await api.post<DairyMilkCosts>(`${base}/custo/`, values)).data,
};
