import {isAxiosError} from 'axios';
import {z} from 'zod';
import {AuthFailure} from '../../services/authApi';
import type {SessionController} from '../auth/sessionController';
import {draftFeatures,draftId,type DraftRecord} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';

/**
 * Individual weighings saved without a connection (plan section 10, second delivery). Each entry keeps its
 * idempotency key: a retry after a timeout or a second device sync never creates a second weighing.
 * States: `pending` (waiting to send), removed when confirmed, `conflict` when the server refuses it.
 */
export const pendingWeightSchema=z.object({
 request_key:z.uuid(), kind:z.enum(['animals','batches']), id:z.uuid(), production:z.enum(['beef','dairy']), farm:z.uuid(), label:z.string().max(120),
 values:z.object({weight_kg:z.string().max(20),weighing_date:z.iso.date(),notes:z.string().max(1000)}), error:z.string().max(500).optional(),
}).strict();
export type PendingWeight=z.infer<typeof pendingWeightSchema>;
export const WEIGHT_FEATURE='cattle-weight' as const;

export function pendingWeightRecord(scope:string,entry:PendingWeight,farmName:string,now:number):DraftRecord{
 return {id:draftId(scope,WEIGHT_FEATURE,entry.request_key),scope,feature:WEIGHT_FEATURE,context:entry.request_key,formVersion:draftFeatures[WEIGHT_FEATURE].version,
  state:'pending',title:`${entry.label} · ${entry.values.weight_kg} kg`,
  route:{pathname:'/cattle/[production]/[id]',params:{production:entry.production,id:entry.id,kind:entry.kind},farm:{id:entry.farm,name:farmName}},
  payload:JSON.stringify(entry),createdAt:now,updatedAt:now};
}

export async function queueWeight(store:DraftStore,scope:string,entry:PendingWeight,farmName:string,now=Date.now()){
 await store.save(pendingWeightRecord(scope,pendingWeightSchema.parse(entry),farmName,now));
}

const refusal=(error:unknown)=>{
 if(error instanceof AuthFailure)return error.key==='unsupported'?'Sem permissão para esta pesagem ou registro indisponível.':null;
 if(!isAxiosError(error)||!error.response||error.response.status>=500)return null; // still offline or uncertain: keep pending
 const data=error.response.data as {detail?:unknown;error?:{detail?:unknown}}|undefined;
 const detail=data?.error?.detail??data?.detail;
 const text=typeof detail==='string'?detail:detail&&typeof detail==='object'?Object.values(detail as Record<string,unknown>).flat().filter(item=>typeof item==='string').join(' '):'';
 return text||`O servidor recusou a pesagem (HTTP ${error.response.status}).`;
};

/** Sends pending weighings once online. Session, permission and the animal/batch are revalidated by
 * ``recordCattleWeight`` before each send. Returns how many were confirmed and how many conflict. */
export async function flushPendingWeights(controller:Pick<SessionController,'recordCattleWeight'|'isOffline'>,store:DraftStore,scope:string){
 let sent=0,conflicts=0;
 for(const record of await store.list(scope)){
  if(record.feature!==WEIGHT_FEATURE||record.state!=='pending')continue;
  if(controller.isOffline())break;
  const parsed=pendingWeightSchema.safeParse(JSON.parse(record.payload));
  if(!parsed.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  const entry=parsed.data;
  try{
   await controller.recordCattleWeight(entry.kind,entry.id,entry.production,entry.farm,entry.values,entry.request_key);
   await store.remove(record.id);sent+=1;
  }catch(error){
   const reason=refusal(error);
   if(reason==null)break; // network or uncertain: try again on the next reconnection, same key
   await store.save({...record,state:'conflict',payload:JSON.stringify({...entry,error:reason.slice(0,500)}),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts};
}

/** Back to `pending` without the refusal note (any queued send: weighing, inspection). */
export async function retryConflict(store:DraftStore,record:DraftRecord){
 let entry:Record<string,unknown>;
 try{entry=JSON.parse(record.payload) as Record<string,unknown>;}catch{return;}
 if(!entry||typeof entry!=='object')return;
 const {error:_ignored,...rest}=entry;
 void _ignored;
 await store.save({...record,state:'pending',payload:JSON.stringify(rest),updatedAt:Date.now()});
}

export function conflictReason(record:DraftRecord){
 try{const value=(JSON.parse(record.payload) as {error?:unknown}).error;return typeof value==='string'?value:'';}catch{return '';}
}

export {refusal as sendRefusal};
