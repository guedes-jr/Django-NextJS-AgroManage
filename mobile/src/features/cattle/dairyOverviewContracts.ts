import { z } from 'zod';
const volume = z.union([z.string().regex(/^\d+(\.\d+)?$/), z.number().finite().nonnegative()]).transform(String);
const count = z.number().int().nonnegative();
const percentage = z.union([z.string().regex(/^\d+(\.\d+)?$/),z.number()])
  .transform(Number).refine(value=>Number.isFinite(value)&&value>=1&&value<=100);
const dropFields = z.object({
  date:z.iso.date(),previous_date:z.iso.date(),drop_percent:percentage,threshold:percentage,
});
const validDrop = (row:z.infer<typeof dropFields>)=>Date.parse(row.date)-Date.parse(row.previous_date)===86400000&&row.drop_percent>=row.threshold;
const dropAlert = dropFields.refine(validDrop);
const animalDrop = dropFields.extend({animal:z.uuid(),identifier:z.string(),name:z.string(),farm:z.uuid(),farm_name:z.string()}).refine(validDrop);
export const dairyOverviewSchema = z.object({
  date: z.iso.date(), herd_as_of: z.iso.date(), lactating_cows: count, total_cows: count,
  non_lactating_cows: count, young_females: count, bulls: count,
  monthly_produced_liters: volume, monthly_discarded_liters: volume,
  monthly_average_per_lactating_cow: volume.nullable(), milked_cows: count.nullable(),
  produced_liters: volume.optional(), discarded_liters: volume.optional(),
  average_per_milked_cow: volume.nullable().optional(), expected_cows: count.optional(),
  pending_cows: count.nullable().optional(), aggregate_mode: z.boolean().optional(),
  drop_alert: dropAlert.nullable().optional(),
  animal_drop_alerts: z.object({count,results:z.array(animalDrop).max(5)}).refine(page=>page.count>=page.results.length).optional(),
});
export function dairyReferenceDate(value: string, today: string) {
  const result = z.iso.date().safeParse(value);
  return result.success && result.data <= today ? result.data : null;
}
