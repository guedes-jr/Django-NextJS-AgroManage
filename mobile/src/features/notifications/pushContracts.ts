import { z } from 'zod';

// Plain contracts (no native modules) shared by the API client, tests and the push module.
export type PushPermission = 'granted' | 'denied' | 'undetermined';
export type PushStatus = PushPermission | 'unsupported' | 'unconfigured';
export const pushTokenSchema = z.string().regex(/^Expo(nent)?PushToken\[[^\]]+\]$/).max(255);
export const pushDeviceSchema = z.object({
  id: z.uuid(), platform: z.enum(['android', 'ios']), app_version: z.string(), permission: z.enum(['granted', 'denied', 'undetermined']),
  is_active: z.boolean(), last_seen_at: z.string(), last_push_at: z.string().nullable(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;
export type PushRegistration = { token: string; platform: 'android' | 'ios'; app_version: string; language: string; permission: PushPermission };

export const pushDataSchema = z.object({ notification_id: z.uuid(), link: z.string().optional() });
export const pushDevicesSchema = z.object({
  devices: z.array(z.object({ id: z.uuid(), platform: z.enum(['android', 'ios']), app_version: z.string(), last_seen_at: z.string(), last_push_at: z.string().nullable() }).loose()),
  browsers: z.array(z.object({ id: z.uuid(), user_agent: z.string(), last_seen_at: z.string() })),
});
export type PushDevices = z.infer<typeof pushDevicesSchema>;

