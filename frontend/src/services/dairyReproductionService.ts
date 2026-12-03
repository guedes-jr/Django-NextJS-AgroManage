import apiClient from "./api";
import { cattleOperations, type StockLotOption } from "./cattleOperationsService";

/** Dairy reproduction page (backend apps/livestock/dairy_reproduction.py). Only dairy-purpose animals. */
export type DairyPhase = "all" | "heifers" | "cows" | "covered" | "pregnant" | "lactating" | "dry" | "calves";
export type DairyStepKind = "protocol_step" | "inseminate" | "diagnosis" | "dry_off" | "prepartum" | "birth" | "weaning" | "breed";
export type DairySituation = "calf" | "male" | "in_heat" | "inseminated" | "lactating_pregnant" | "prepartum" | "dry_pregnant" | "pregnant"
  | "in_protocol" | "postpartum" | "lactating_open" | "dry_open" | "ready" | "heifer" | "open";
export type DairyAction = "protocol_step" | "start_protocol" | "mating" | "heat" | "cancel_heat" | "breeding_exam" | "diagnosis" | "birth"
  | "abortion" | "dry_off" | "weaning" | "vaccination" | "health" | "weighing" | "move_batch" | "sale" | "cull" | "death";
export type DairyNextStep = { kind: DairyStepKind; date: string; overdue: boolean; title?: string; run?: string; step?: string; instructions?: string; start_date?: string; is_insemination?: boolean } | null;
export type DairyProtocolStage = { step: string; date: string; title: string; instructions: string; start_date: string };
export type DairyProtocolStageInput = { step: string; expected_date: string; outcome: "done" | "rescheduled"; date: string; cost?: string; notes?: string };
export const protocolStage = (step: DairyNextStep): DairyProtocolStage | undefined =>
  step?.kind === "protocol_step" && step.step && step.title && step.start_date
    ? { step: step.step, date: step.date, title: step.title, start_date: step.start_date, instructions: step.instructions ?? "" }
    : undefined;
export type DairyAnimalRow = {
  id: string; identifier: string; name: string; farm: string; farm_name: string; batch: string | null; batch_code: string;
  category: string; gender: "F" | "M"; reproductive_status: string; is_lactating: boolean; situation: DairySituation;
  next_step: DairyNextStep; age_days: number | null; age_months: number | null; current_weight_kg: string | null;
  lactation_number: number; last_calving_date: string | null; dim: number | null; milk_today_liters: string | null;
  last_mating_date: string | null; last_mating_type: "natural" | "ai" | "iatf" | null; expected_birth_date: string | null;
  gestation_days: number | null; dry_off_date: string | null; days_dry: number | null; days_to_calving: number | null;
  heat_date: string | null; in_heat: boolean; dam_identifier: string; weaning_date: string | null;
};
export type DairyIndexKey = "first_service_conception" | "services_per_conception" | "days_open" | "calving_interval" | "heat_detection" | "pregnancy_loss";
export type DairyIndex = { value: string | null; goal: string; direction: "min" | "max"; status: "met" | "near" | "off" | "no_data"; sample: number };
export type DairySummary = {
  today: string; counts: Record<string, number>; pregnancy_rate: string | null;
  alerts: { kind: DairyStepKind; count: number; days_late: number }[];
  upcoming: { date: string; kind: DairyStepKind; count: number }[];
  indices: Record<DairyIndexKey, DairyIndex> & { period_start: string; period_end: string };
};
export type DairyAnimalsPage = { count: number; page: number; page_size: number; kpis: Record<string, number | string | null>; results: DairyAnimalRow[] };
export const dairyDueBuckets = ["overdue", "today", "soon", "later"] as const;
type DairyDueBucket = typeof dairyDueBuckets[number];
export type DairyPendingPage = Omit<DairyAnimalsPage, "results"> & {
  due_counts?: Record<DairyDueBucket, number>;
  snapshot_date?: string;
  results: (DairyAnimalRow & { due_bucket?: DairyDueBucket; alert_key?: string })[];
};
export type DairyAlertAction = "dismiss" | "snooze";
export type DairyActions = { primary: DairyAction | null; items: DairyAction[] };
export type DairyContext = Pick<DairyAnimalRow, "id" | "identifier" | "name" | "farm" | "farm_name" | "batch_code" | "category" | "gender"
  | "reproductive_status" | "is_lactating" | "situation" | "next_step" | "expected_birth_date" | "dim" | "gestation_days" | "days_to_calving" | "in_heat">
  & { last_procedure: { title: string; date: string } | null; actions: DairyActions };
export type DairyRecord = DairyAnimalRow & {
  breed_name: string; birth_date: string | null; entry_date: string | null; days_on_farm: number | null; origin: "born" | "purchased";
  births: number; calves: number; sire: string; notes: string; last_procedure: { title: string; date: string } | null; actions: DairyActions;
  reproduction: { last_mating_date: string | null; mating_type: "natural" | "ai" | "iatf" | null; sire_or_semen: string; expected_dry_off_date: string | null; losses: number; heats: number; protocols: number };
  weights: { current: string | null; last_date: string | null; gain: { kg: string; per_day: string } | null };
  health: { date: string | null; title: string; kind: string }[];
};
export type DairyAnimalsQuery = { farm?: string; phase?: DairyPhase; search?: string; batch?: string; situation?: string; pending?: boolean; home?: boolean; page?: number; page_size?: number };
export type DairyGoal = { key: DairyIndexKey; value: string; default: string; direction: "min" | "max"; min: string; max: string };
export type DairyCullReason = "low_production" | "reproductive" | "health" | "age" | "behavior" | "other";
export type MedicationLot = StockLotOption & { withdrawal_days: number };

export const dairyVaccineDoseTypes = ["unica", "primeira", "segunda", "terceira", "reforco"] as const;
export type DairyVaccineDoseType = typeof dairyVaccineDoseTypes[number];
export type DairyVaccineOption = { id: string; name: string; configured: boolean };
export type DairyVaccinationInput = {
  request_key: string; application_date: string; notes: string;
  doses: { vaccine_item: string | null; vaccine_name: string; dosage_ml: string | null; dose_type: DairyVaccineDoseType }[];
};

const base = "/livestock/cattle";
const scope = (farm?: string) => ({ production: "dairy", ...(farm ? { farm } : {}) });
const clean = (query: DairyAnimalsQuery) => Object.fromEntries(Object.entries(query).filter(([, value]) => value !== "" && value !== undefined && value !== false));

export const dairyReproduction = {
  summary: async (farm?: string, signal?: AbortSignal) =>
    (await apiClient.get<DairySummary>(`${base}/dairy-reproduction/summary/`, { params: scope(farm), signal })).data,
  animals: async (query: DairyAnimalsQuery, signal?: AbortSignal) =>
    (await apiClient.get<DairyAnimalsPage>(`${base}/dairy-reproduction/animals/`, { params: { ...clean(query), production: "dairy" }, signal })).data,
  pending: async (query: DairyAnimalsQuery, signal?: AbortSignal) =>
    (await apiClient.get<DairyPendingPage>(`${base}/dairy-reproduction/pending/`, { params: { ...clean(query), production: "dairy" }, signal })).data,
  alertPreference: async (animal: string, action: DairyAlertAction, alert_key: string, snapshot_date: string) =>
    (await apiClient.post(`${base}/dairy-reproduction/alert-preference/${animal}/`, { action, alert_key, snapshot_date }, { params: scope() })).data,
  record: async (id: string, signal?: AbortSignal) =>
    (await apiClient.get<DairyRecord>(`${base}/dairy-reproduction/record/${id}/`, { params: scope(), signal })).data,
  context: async (id: string, signal?: AbortSignal) =>
    (await apiClient.get<DairyContext>(`${base}/dairy-reproduction/context/${id}/`, { params: scope(), signal })).data,
  heat: async (id: string, farm: string, values: { date: string; notes?: string }) =>
    (await apiClient.post(`${base}/animals/${id}/record-heat/`, values, { params: scope(farm) })).data,
  cancelHeat: async (id: string, farm: string) =>
    (await apiClient.post(`${base}/animals/${id}/cancel-heat/`, {}, { params: scope(farm) })).data,
  exam: async (id: string, farm: string, values: { date: string; result: string; notes?: string; cost_per_animal?: string }) =>
    (await apiClient.post(`${base}/animals/${id}/breeding-exam/`, values, { params: scope(farm) })).data,
  protocolStage: async (id: string, farm: string, input: DairyProtocolStageInput) =>
    (await apiClient.post(`${base}/animals/${id}/dairy-protocol-stage/`, input, { params: scope(farm) })).data,
  vaccines: async (id: string, farm: string, signal?: AbortSignal) => {
    const vaccines: DairyVaccineOption[] = [];
    for (let page = 1; ; page++) {
      const { data } = await apiClient.get<{ next: string | null; results: DairyVaccineOption[] }>(`${base}/animals/${id}/dairy-vaccinations/`,
        { params: { ...scope(farm), page, page_size: 100 }, signal });
      vaccines.push(...data.results);
      if (!data.next) return vaccines;
    }
  },
  vaccinate: async (id: string, farm: string, input: DairyVaccinationInput) =>
    (await apiClient.post<{ ids: string[] }>(`${base}/animals/${id}/dairy-vaccinations/`, input, { params: scope(farm) })).data,
  dryOff: async (id: string, farm: string, values: Record<string, string | null>) =>
    (await apiClient.post<{ management: string | null }>(`${base}/animals/${id}/dairy-dry-off/`, values, { params: scope(farm) })).data,
  goals: async (signal?: AbortSignal) => (await apiClient.get<DairyGoal[]>(`${base}/dairy-reproduction/goals/`, { params: scope(), signal })).data,
  saveGoals: async (values: Partial<Record<DairyIndexKey, string>>) => (await apiClient.put<DairyGoal[]>(`${base}/dairy-reproduction/goals/`, values, { params: scope() })).data,
  sell: async (id: string, farm: string, values: Record<string, string | null>) =>
    (await apiClient.post(`${base}/animals/${id}/sell-animal/`, values, { params: scope(farm) })).data,
  cull: async (id: string, farm: string, values: { date: string; reason: string; notes: string }) =>
    (await apiClient.post(`${base}/animals/${id}/cull/`, values, { params: scope(farm) })).data,
  moveBatch: async (id: string, farm: string, values: { destination: string; reason: string }) =>
    (await apiClient.post(`${base}/animals/${id}/move-batch/`, values, { params: scope(farm) })).data,
  medicationLots: async () => {
    const lots: MedicationLot[] = [];
    for (let page = 1; ; page++) {
      const data = await cattleOperations.page<MedicationLot>("stock-lots", { page_size: 100, page });
      lots.push(...data.results);
      if (!data.next) return lots;
    }
  },
};
