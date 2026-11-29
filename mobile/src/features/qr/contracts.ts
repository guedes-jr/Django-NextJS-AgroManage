import {z} from 'zod';

// QR labels (backend apps/farms/qr.py, plan section 13); the same contract as the web /q/<token> page.
export const qrKindSchema=z.enum(['tank','asset','batch']);
export const qrTargetSchema=z.object({
 id:z.uuid(),kind:qrKindSchema,object_id:z.uuid(),label:z.string(),status:z.literal('active'),name:z.string(),
 farm:z.object({id:z.uuid(),name:z.string()}),actions:z.array(z.enum(['tank_temperature','inspection'])),production:z.string().nullable(),
}).loose();
export type QrTarget=z.infer<typeof qrTargetSchema>;
export const inspectionResultSchema=z.enum(['ok','attention','failure']);
export type InspectionResult=z.infer<typeof inspectionResultSchema>;
export const inspectionInputSchema=z.object({
 kind:z.enum(['asset','batch']),object_id:z.uuid(),result:inspectionResultSchema,notes:z.string().max(2000),date:z.iso.date(),qr_label:z.uuid().optional(),request_key:z.uuid(),
}).superRefine((value,ctx)=>{if(value.result!=='ok'&&value.notes.trim().length<5)ctx.addIssue({code:'custom',path:['notes'],message:'notes'});});
export type InspectionInput=z.infer<typeof inspectionInputSchema>;
export const inspectionSchema=z.object({id:z.uuid(),object_id:z.uuid(),result:inspectionResultSchema,date:z.iso.date()}).loose();
export const inspectionListSchema=z.object({results:z.array(inspectionSchema.extend({notes:z.string().default(''),created_by:z.string().nullable().default(null)}))});
export const canReadInspections=(role:string)=>role==='admin'||role==='manager';

const TOKEN=/^[A-Za-z0-9_-]{8,40}$/;
/** Token printed in the label: accepts the full address (<site>/q/<token>) or the bare token. Anything else is not ours. */
export function tokenFromCode(value:string):string|null{
 const text=value.trim();
 if(TOKEN.test(text))return text;
 const match=/\/q\/([A-Za-z0-9_-]{8,40})\/?(?:[?#].*)?$/.exec(text);
 return match?.[1]??null;
}

export type QrFailure='revoked'|'inactive'|'forbidden'|'unknown'|'offline'|'error';
export function qrFailure(status:number|null|undefined,offline=false):QrFailure{
 if(offline)return 'offline';
 return status===410?'revoked':status===409?'inactive':status===403?'forbidden':status===404?'unknown':'error';
}
/** Where a tank label leads: the tank detail already holds temperature and quality entries. */
export const tankDestination=(target:QrTarget)=>({pathname:'/milk/tank',params:{id:target.object_id,farm:target.farm.id}});
