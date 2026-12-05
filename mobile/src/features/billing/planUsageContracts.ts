import {z} from 'zod';

const money=z.string().regex(/^-?\d+(\.\d{1,2})?$/);
/** One livestock segment measured against the ceiling of the contracted price tier. */
export const planUsageRowSchema=z.object({
 segment_code:z.string(),segment_name:z.string(),metric_label:z.string(),used:z.number().int(),limit:z.number().int(),
 tier_label:z.string(),exceeded:z.boolean(),
 upgrade:z.object({available:z.boolean(),tier:z.string().nullable(),tier_label:z.string(),limit:z.number().int().nullable()}).nullable(),
});
export const planUsageSchema=z.object({results:z.array(planUsageRowSchema),can_upgrade:z.boolean()});
/** Second window: what the move costs now (pro rata of the days left) and from the next cycle on. */
export const planUpgradePreviewSchema=planUsageRowSchema.extend({
 tier:z.uuid(),new_tier_label:z.string(),new_limit:z.number().int().nullable(),billing_cycle:z.enum(['monthly','yearly','custom']),
 months:z.number().int(),trialing:z.boolean(),current_monthly_total:money,new_monthly_total:money,monthly_difference:money,
 prorated_amount:money,current_period_total:money,remaining_days:z.number().int(),period_days:z.number().int(),period_end:z.iso.date().nullable(),
});
export const planUpgradeResultSchema=planUpgradePreviewSchema.extend({
 invoice:z.object({id:z.uuid(),number:z.string(),total:money}).nullable(),
});
export type PlanUsageRow=z.infer<typeof planUsageRowSchema>;
export type PlanUsage=z.infer<typeof planUsageSchema>;
export type PlanUpgradePreview=z.infer<typeof planUpgradePreviewSchema>;
export type PlanUpgradeResult=z.infer<typeof planUpgradeResultSchema>;
/** The herd or the price changed after the second window: the server sends the new values. */
export class PlanUpgradeStale extends Error{
 constructor(readonly preview:PlanUpgradePreview){super('plan upgrade stale');}
}
export const exceededRows=(usage:PlanUsage)=>usage.results.filter(row=>row.exceeded);
