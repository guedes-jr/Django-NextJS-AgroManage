import {z} from 'zod';

/** Contract of a queued routine command (see commandOutbox.ts); kept free of app imports so the API client can use it. */
/** Only relative API paths of the allowlisted routines can be queued (no host, no traversal). */
export const queuedPaths=[
 /^veterinary\/procedures\/$/,
 /^veterinary\/animals\/[0-9a-f-]{36}\/quick\/$/,
 /^livestock\/health\/records\/$/,
 /^tasks\/$/,
 /^livestock\/cattle\/dairy-(?:sales|feeding)\/$/,
] as const;
export const isQueueablePath=(path:string)=>queuedPaths.some(pattern=>pattern.test(path));

export const queuedCommandSchema=z.object({
 key:z.uuid(),
 path:z.string().max(200).refine(isQueueablePath,'path'),
 body:z.record(z.string(),z.unknown()),
 /** Query string of the original call (e.g. health records use ?view=mobile). */
 params:z.record(z.string().max(40),z.string().max(100)).default({}),
 label:z.string().max(200),
 /** TanStack Query keys refreshed after the command is accepted. */
 invalidate:z.array(z.string().max(60)).max(20).default([]),
 error:z.string().max(500).optional(),
});
export type QueuedCommand=z.infer<typeof queuedCommandSchema>;
