import {z} from 'zod';
import type {SessionController} from '../auth/sessionController';
import {draftFeatures,draftId,type DraftRecord} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {feedingCommandSchema,type FeedingCommand} from '../feeding/contracts';
import {sendRefusal} from './weightOutbox';

/**
 * Daily feeding reviewed and confirmed without a connection (plan section 10). The command keeps its
 * `request_key`, so the send after reconnecting (or a second attempt) records the feeding only once;
 * stock and permissions are revalidated by the server at send time.
 */
export const FEEDING_FEATURE='feeding-queued' as const;
export const pendingFeedingSchema=z.object({command:feedingCommandSchema,label:z.string().max(200),error:z.string().max(500).optional()});

export function pendingFeedingRecord(scope:string,entry:z.infer<typeof pendingFeedingSchema>,now:number):DraftRecord{
 return {id:draftId(scope,FEEDING_FEATURE,entry.command.request_key),scope,feature:FEEDING_FEATURE,context:entry.command.request_key,formVersion:draftFeatures[FEEDING_FEATURE].version,state:'pending',
  title:`${entry.label} · ${entry.command.quantity_kg} kg`,route:{pathname:'/feeding/batch',params:{production:entry.command.production,batch:entry.command.batch,farm:entry.command.farm},farm:null},
  payload:JSON.stringify(entry),createdAt:now,updatedAt:now};
}

export async function queueFeeding(store:DraftStore,scope:string,command:FeedingCommand,label:string,now=Date.now()){
 await store.save(pendingFeedingRecord(scope,pendingFeedingSchema.parse({command,label}),now));
}

export async function flushPendingFeeding(controller:Pick<SessionController,'saveDailyFeeding'|'isOffline'>,store:DraftStore,scope:string){
 let sent=0,conflicts=0;
 for(const record of await store.list(scope)){
  if(record.feature!==FEEDING_FEATURE||record.state!=='pending')continue;
  if(controller.isOffline())break;
  const parsed=pendingFeedingSchema.safeParse(JSON.parse(record.payload));
  if(!parsed.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  // reconcile=true: an earlier uncertain send with the same key is matched instead of rejected.
  try{await controller.saveDailyFeeding(parsed.data.command,true);await store.remove(record.id);sent+=1;}
  catch(error){
   const reason=sendRefusal(error);
   if(reason==null)break;
   await store.save({...record,state:'conflict',payload:JSON.stringify({...parsed.data,error:reason.slice(0,500)}),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts};
}
