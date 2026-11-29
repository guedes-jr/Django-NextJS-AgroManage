import {z} from 'zod';
import type {SessionController} from '../auth/sessionController';
import {WeighingContextChanged,WeighingSaveUnconfirmed} from '../../services/authApi';
import {weighingInputSchema,type WeighingInput} from '../cattle/weighingContracts';
import {draftFeatures,draftId,type DraftRecord} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {sendRefusal} from './weightOutbox';

/**
 * Collective weighing confirmed without a connection (plan section 10). Each animal carries the version
 * read when it was weighed: if a send already went through (or someone changed the animal), the server
 * refuses the version and the entry becomes a conflict for review — it never records twice.
 */
export const COLLECTIVE_WEIGHING_FEATURE='weighing-queued' as const;
export const pendingCollectiveWeighingSchema=z.object({key:z.uuid(),input:weighingInputSchema,label:z.string().max(200),error:z.string().max(500).optional()});

export function pendingCollectiveWeighingRecord(scope:string,entry:z.infer<typeof pendingCollectiveWeighingSchema>,now:number):DraftRecord{
 return {id:draftId(scope,COLLECTIVE_WEIGHING_FEATURE,entry.key),scope,feature:COLLECTIVE_WEIGHING_FEATURE,context:entry.key,formVersion:draftFeatures[COLLECTIVE_WEIGHING_FEATURE].version,state:'pending',
  title:`${entry.label} · ${entry.input.entries.length}`,route:{pathname:'/cattle/[production]',params:{production:entry.input.production},farm:null},payload:JSON.stringify(entry),createdAt:now,updatedAt:now};
}

export async function queueCollectiveWeighing(store:DraftStore,scope:string,entry:{key:string;input:WeighingInput;label:string},now=Date.now()){
 await store.save(pendingCollectiveWeighingRecord(scope,pendingCollectiveWeighingSchema.parse(entry),now));
}

export async function flushPendingCollectiveWeighings(controller:Pick<SessionController,'createWeighing'|'isOffline'>,store:DraftStore,scope:string){
 let sent=0,conflicts=0;
 for(const record of await store.list(scope)){
  if(record.feature!==COLLECTIVE_WEIGHING_FEATURE||record.state!=='pending')continue;
  if(controller.isOffline())break;
  const parsed=pendingCollectiveWeighingSchema.safeParse(JSON.parse(record.payload));
  if(!parsed.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  try{await controller.createWeighing(parsed.data.input);await store.remove(record.id);sent+=1;}
  catch(error){
   if(error instanceof WeighingSaveUnconfirmed)break; // uncertain: retry later; the animal versions prevent a second record
   // Context changed: empty reason, so the list shows the localized conflict note.
   const reason=error instanceof WeighingContextChanged?'':sendRefusal(error);
   if(reason==null)break;
   await store.save({...record,state:'conflict',payload:JSON.stringify(reason?{...parsed.data,error:reason.slice(0,500)}:parsed.data),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts};
}
