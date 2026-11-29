import {z} from 'zod';
import type {SessionController} from '../auth/sessionController';
import {draftFeatures,draftId,type DraftRecord} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {inspectionInputSchema} from '../qr/contracts';
import {sendRefusal} from './weightOutbox';

/**
 * Field inspections saved without a connection (plan section 13). The QR was read online (the item and
 * farm were confirmed); only the send waits. The `request_key` keeps retries from creating duplicates.
 */
export const pendingInspectionSchema=z.object({input:inspectionInputSchema,label:z.string().max(200),farm:z.object({id:z.uuid(),name:z.string().max(200)}),error:z.string().max(500).optional()}).strict();
export type PendingInspection=z.infer<typeof pendingInspectionSchema>;
export const INSPECTION_FEATURE='field-inspection' as const;

export function pendingInspectionRecord(scope:string,entry:PendingInspection,now:number):DraftRecord{
 return {id:draftId(scope,INSPECTION_FEATURE,entry.input.request_key),scope,feature:INSPECTION_FEATURE,context:entry.input.request_key,formVersion:draftFeatures[INSPECTION_FEATURE].version,
  state:'pending',title:entry.label,route:{pathname:'/scan',params:{},farm:entry.farm},payload:JSON.stringify(entry),createdAt:now,updatedAt:now};
}

export async function queueInspection(store:DraftStore,scope:string,entry:PendingInspection,now=Date.now()){
 await store.save(pendingInspectionRecord(scope,pendingInspectionSchema.parse(entry),now));
}

export async function flushPendingInspections(controller:Pick<SessionController,'recordInspection'|'isOffline'>,store:DraftStore,scope:string){
 let sent=0,conflicts=0;
 for(const record of await store.list(scope)){
  if(record.feature!==INSPECTION_FEATURE||record.state!=='pending')continue;
  if(controller.isOffline())break;
  const parsed=pendingInspectionSchema.safeParse(JSON.parse(record.payload));
  if(!parsed.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  try{await controller.recordInspection(parsed.data.input);await store.remove(record.id);sent+=1;}
  catch(error){
   const reason=sendRefusal(error);
   if(reason==null)break;
   await store.save({...record,state:'conflict',payload:JSON.stringify({...parsed.data,error:reason.slice(0,500)}),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts};
}
