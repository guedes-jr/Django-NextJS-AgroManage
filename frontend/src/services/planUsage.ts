import apiClient from "./api";

/** One livestock segment measured against the ceiling of the contracted price tier. */
export type PlanUsageRow = {
  segment_code: string; segment_name: string; metric_label: string; used: number; limit: number; tier_label: string;
  exceeded: boolean; upgrade: { available: boolean; tier: string | null; tier_label: string; limit: number | null } | null;
};
export type PlanUsage = { results: PlanUsageRow[]; can_upgrade: boolean };
/** Second window: what the move to the tier that fits costs now and from the next cycle on. */
export type PlanUpgradePreview = PlanUsageRow & {
  tier: string; new_tier_label: string; new_limit: number | null; billing_cycle: "monthly" | "yearly" | "custom"; months: number; trialing: boolean;
  current_monthly_total: string; new_monthly_total: string; monthly_difference: string; prorated_amount: string;
  current_period_total: string; remaining_days: number; period_days: number; period_end: string | null;
};
export type PlanUpgradeResult = PlanUpgradePreview & { invoice: { id: string; number: string; total: string } | null };

const path = "/organizations/me/subscription/plan-usage/";
export const planUsageService = {
  get: async (signal?: AbortSignal) => (await apiClient.get<PlanUsage>(path, { signal })).data,
  preview: async (segment_code: string) => (await apiClient.post<PlanUpgradePreview>(path, { segment_code })).data,
  confirm: async (value: PlanUpgradePreview) => (await apiClient.post<PlanUpgradeResult>(path, {
    segment_code: value.segment_code, tier: value.tier, prorated_amount: value.prorated_amount, confirm: true,
  })).data,
};
