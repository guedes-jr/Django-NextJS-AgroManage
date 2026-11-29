import {z} from 'zod';

// Read-only monitoring cards of the platform area (Web keeps the configuration):
// integrations and deliveries (IntegrationOperation), activation report and backups.
export const integrationRowSchema=z.object({id:z.uuid(),purpose:z.string(),purpose_display:z.string(),provider_name:z.string(),display_name:z.string(),environment:z.string(),
 is_enabled:z.boolean(),is_default:z.boolean(),ready:z.boolean(),health:z.object({status:z.string(),message:z.string(),checked_at:z.string().nullable()}),credentials_expire_at:z.string().nullable().optional()}).loose();
export const integrationListSchema=z.array(integrationRowSchema);
export const operationRowSchema=z.object({id:z.uuid(),created_at:z.string(),purpose:z.string(),provider:z.string(),channel:z.string(),operation:z.string(),status:z.string(),status_display:z.string(),
 reason:z.string(),attempts:z.number(),latency_ms:z.number().nullable(),organization:z.object({id:z.uuid(),name:z.string()}).nullable()}).loose();
export const operationListSchema=z.array(operationRowSchema);
export const activationSchema=z.object({period_days:z.number(),cohort:z.number(),activated:z.number(),activation_rate:z.number().nullable(),median_hours_to_first_operation:z.number().nullable(),
 checklist_rate:z.number().nullable(),next_week_eligible:z.number(),returned_next_week:z.number(),next_week_return_rate:z.number().nullable()}).loose();
export const backupRowSchema=z.object({organization:z.object({id:z.uuid(),name:z.string()}),frequency:z.string(),hour:z.number(),retention:z.number(),last_verified_at:z.string().nullable(),
 last_failure:z.object({stage:z.string(),code:z.string(),at:z.string()}).nullable(),alerts:z.array(z.object({code:z.string(),severity:z.string()}))}).loose();
export const backupListSchema=z.object({results:z.array(backupRowSchema)});
export const OPERATION_STATUSES=['','failed','unknown','skipped','delivered','sent'] as const;
export type OperationStatus=typeof OPERATION_STATUSES[number];
export const operationTone=(status:string)=>status==='failed'?'danger' as const:status==='unknown'?'warning' as const:status==='delivered'||status==='sent'?'success' as const:'neutral' as const;
