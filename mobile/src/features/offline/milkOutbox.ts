import {z} from 'zod';
import type {SessionController} from '../auth/sessionController';
import {draftFeatures,draftId,type DraftRecord} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {milkCommandSchema,milkValuesSchema,type MilkCommand,type MilkValues} from '../milk/contracts';
import {sendRefusal} from './weightOutbox';

/**
 * New milk records saved without a connection (plan section 10). Only new records (never edits). The
 * server keeps one record per animal/date/session and per farm/date, so a replay after an uncertain
 * send cannot duplicate: it comes back as a refusal and stays as `conflict` for review.
 */
export const MILK_FEATURE='milk-queued' as const;
export const pendingMilkSchema=z.object({key:z.uuid(),command:milkCommandSchema,values:z.record(z.string(),z.string()),label:z.string().max(200),error:z.string().max(500).optional()});
export type PendingMilk=z.infer<typeof pendingMilkSchema>;

export function pendingMilkRecord(scope:string,entry:PendingMilk,now:number):DraftRecord{
 const params:Record<string,string>={mode:entry.command.mode,date:entry.command.date,farm:entry.command.farm};
 if(entry.command.mode==='individual')params.animal=entry.command.animal;
 return {id:draftId(scope,MILK_FEATURE,entry.key),scope,feature:MILK_FEATURE,context:entry.key,formVersion:draftFeatures[MILK_FEATURE].version,state:'pending',
  title:`${entry.label} · ${entry.values.liters} L`,route:{pathname:'/milk',params,farm:null},payload:JSON.stringify(entry),createdAt:now,updatedAt:now};
}

export async function queueMilk(store:DraftStore,scope:string,entry:{key:string;command:MilkCommand;values:MilkValues;label:string},now=Date.now()){
 if(entry.command.id)throw new Error('only new records are queued');
 await store.save(pendingMilkRecord(scope,pendingMilkSchema.parse(entry),now));
}

export async function flushPendingMilk(controller:Pick<SessionController,'saveMilk'|'isOffline'>,store:DraftStore,scope:string){
 let sent=0,conflicts=0;
 for(const record of await store.list(scope)){
  if(record.feature!==MILK_FEATURE||record.state!=='pending')continue;
  if(controller.isOffline())break;
  const parsed=pendingMilkSchema.safeParse(JSON.parse(record.payload));
  const values=parsed.success?milkValuesSchema(parsed.data.command.mode).safeParse(parsed.data.values):null;
  if(!parsed.success||!values?.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  try{await controller.saveMilk(parsed.data.command,values.data);await store.remove(record.id);sent+=1;}
  catch(error){
   const reason=sendRefusal(error);
   if(reason==null)break;
   await store.save({...record,state:'conflict',payload:JSON.stringify({...parsed.data,error:reason.slice(0,500)}),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts};
}
