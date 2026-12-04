import {z} from 'zod';

export const accountSecuritySchema=z.object({
 mfa_enabled:z.boolean(),
 has_password:z.boolean(),
 can_revoke_others:z.boolean(),
 sessions:z.array(z.object({id:z.uuid(),device:z.string(),browser:z.string(),last_seen_at:z.string(),current:z.boolean()})),
 events:z.array(z.object({id:z.number(),kind:z.string(),device:z.string(),browser:z.string(),created_at:z.string()})),
});
