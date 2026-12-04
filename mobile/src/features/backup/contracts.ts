import {z} from 'zod';

// Organization backup (backend apps/backups): administrator reads history and sets activation,
// frequency and time. Destination, credentials and retention stay with the platform.
export const backupStatusSchema=z.enum(['queued','generating','transferring','verifying','verified','failed','expired']);
export const backupRunSchema=z.object({id:z.uuid(),status:backupStatusSchema,trigger:z.string(),error_stage:z.string(),error_code:z.string(),size:z.number().nullable(),destination:z.string(),
 created_at:z.string(),verified_at:z.string().nullable(),records:z.number().nullable().optional()}).loose();
export const backupOverviewSchema=z.object({
 policy:z.object({enabled:z.boolean(),frequency:z.enum(['daily','weekly']),hour:z.number().int().min(0).max(23),weekday:z.number().int().min(0).max(6),retention:z.number()}),
 storage:z.object({verified_count:z.number().int().nonnegative(),verified_bytes:z.number().int().nonnegative()}).optional(),
 destination:z.string().nullable(),next_run_at:z.string().nullable(),last_verified:backupRunSchema.nullable(),runs:z.array(backupRunSchema),
 alerts:z.array(z.object({code:z.string(),severity:z.string()})),
}).loose();
export type BackupOverview=z.infer<typeof backupOverviewSchema>;
export type BackupRun=z.infer<typeof backupRunSchema>;
export const backupPolicyInputSchema=z.object({enabled:z.boolean().optional(),frequency:z.enum(['daily','weekly']).optional(),hour:z.number().int().min(0).max(23).optional(),weekday:z.number().int().min(0).max(6).optional()}).strict();
export type BackupPolicyInput=z.infer<typeof backupPolicyInputSchema>;
export const canManageBackup=(role:string)=>role==='admin';
export const KNOWN_ERRORS=['key_unavailable','destination_not_configured','quota_exceeded','timeout','checksum_mismatch','rate_limited'] as const;
export const errorKey=(code:string)=>(KNOWN_ERRORS as readonly string[]).includes(code)?code as typeof KNOWN_ERRORS[number]:'other';
