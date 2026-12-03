import apiClient from "./api";

type DairyDropAlert = { date: string; previous_date: string; drop_percent: number | string; threshold: number | string };
export type DairyAnimalDropAlert = DairyDropAlert & { animal: string; identifier: string; name: string; farm: string; farm_name: string };

export type DairyOverview = {
  date: string; herd_as_of: string; lactating_cows: number; total_cows: number;
  non_lactating_cows: number; young_females: number; bulls: number;
  produced_liters: string; discarded_liters: string; usable_liters: string;
  milked_cows: number | null; average_per_milked_cow: string | null;
  expected_cows?: number; pending_cows?: number | null; aggregate_mode?: boolean;
  drop_alert?: DairyDropAlert | null;
  animal_drop_alerts?: { count: number; results: DairyAnimalDropAlert[] };
  monthly_produced_liters: string; monthly_discarded_liters: string;
  monthly_usable_liters: string; monthly_average_per_lactating_cow: string | null;
};
export const dairyService = {
  overview: async (date: string, signal?: AbortSignal) =>
    (await apiClient.get<DairyOverview>("/livestock/cattle/dairy-overview/", { params: { date }, signal })).data,
};
