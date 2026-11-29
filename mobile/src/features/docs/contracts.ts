import {z} from 'zod';

// Documentation favorites and improvement protocols (backend apps/wiki/engagement.py, improvements.py).
export const wikiFavoriteSchema=z.object({slug:z.string(),title:z.string(),summary:z.string(),book_name:z.string(),saved_at:z.string()}).loose();
export const improvementStatusSchema=z.enum(['analysis','development','done','declined']);
export const improvementSchema=z.object({id:z.uuid(),protocol:z.string(),title:z.string(),status:improvementStatusSchema,status_note:z.string(),created_at:z.string()}).loose();
export type WikiFavorite=z.infer<typeof wikiFavoriteSchema>;
export type Improvement=z.infer<typeof improvementSchema>;
export const improvementTone=(status:Improvement['status'])=>status==='done'?'success' as const:status==='development'?'info' as const:status==='declined'?'neutral' as const:'warning' as const;
