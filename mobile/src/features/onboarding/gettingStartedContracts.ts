import {z} from 'zod';

// First-operation checklist (backend apps/organizations/getting_started.py).
export const checklistStepSchema=z.object({code:z.enum(['farm','dairy_animals','first_milk']),done:z.boolean(),allowed:z.boolean(),farm:z.object({id:z.uuid(),name:z.string()}).nullish()});
export const checklistSchema=z.object({
 visible:z.boolean(),state:z.enum(['active','postponed','dismissed','']),completed:z.boolean().optional(),
 segments:z.array(z.object({code:z.string(),steps:z.array(checklistStepSchema),completed:z.boolean()})),
}).loose();
export type Checklist=z.infer<typeof checklistSchema>;
export type ChecklistStep=z.infer<typeof checklistStepSchema>;
/** Steps that open a native form, through the same catalog as the "+" button; the farm form is web only. */
export const stepQuickAction:Record<ChecklistStep['code'],'dairyAnimal'|'milk'|null>={farm:null,dairy_animals:'dairyAnimal',first_milk:'milk'};
