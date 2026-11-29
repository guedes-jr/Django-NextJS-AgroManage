import { z } from 'zod';

// Monthly milk closing (backend apps/livestock/milk_closing.py). Money and liters come as strings.
const indicators = z.object({ volume_liters: z.string(), produced_liters: z.string(), discarded_liters: z.string(), revenue: z.string(), feed_cost: z.string(), feed_cost_per_liter: z.string().nullable() });
export const milkClosingSchema = z.object({
  id: z.uuid().nullable(), status: z.enum(['not_started', 'open', 'review', 'closed']), status_display: z.string(), version: z.number().int(),
  closed_at: z.string().nullish(), closed_by: z.string().nullish(), competence: z.string(), farm: z.object({ id: z.uuid(), name: z.string() }),
  indicators, computed: z.object({ volume_liters: z.string(), revenue: z.string(), feed_cost: z.string() }),
  pending: z.array(z.object({ code: z.string(), count: z.number(), message: z.string() })), rules: z.array(z.string()),
  adjustments: z.array(z.object({ id: z.uuid(), indicator: z.enum(['volume', 'revenue', 'feed_cost']), indicator_display: z.string(), amount: z.string(), justification: z.string(), created_by: z.string() }).loose()),
  history: z.array(z.object({ version: z.number(), closed_by: z.string().nullable(), reopened_by: z.string(), reopen_reason: z.string(), indicators: indicators.nullable() }).loose()),
  sources: z.object({
    production: z.array(z.object({ date: z.string(), liters: z.string(), discarded: z.string() }).loose()),
    revenue: z.array(z.object({ id: z.uuid(), date: z.string(), liters: z.string(), amount: z.string().nullable(), buyer: z.string() }).loose()),
    feed: z.array(z.object({ id: z.string(), date: z.string(), description: z.string(), amount: z.string().nullable() }).loose()),
  }),
}).loose();
export type MilkClosing = z.infer<typeof milkClosingSchema>;
export type MilkClosingAction = 'review' | 'close' | 'reopen' | 'adjustments' | 'remove-adjustment';
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export function previousMonth(now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
/** Managers and administrators close months (same rule as the cost report). */
export function canCloseMilk(role: string) { return role === 'admin' || role === 'manager'; }
