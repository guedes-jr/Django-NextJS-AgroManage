import {isAxiosError} from 'axios';
import {AuthFailure} from '../../services/authApi';
import {draftFeatures,draftId,type DraftRecord,type DraftRoute} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {queuedCommandSchema,type QueuedCommand} from './commandContracts';

export {isQueueablePath,queuedCommandSchema,queuedPaths,type QueuedCommand} from './commandContracts';

/**
 * Generic send queue for registration routines (decision of 03/12/2026: every routine works offline).
 *
 * A command is the exact POST the screen would make, plus an `Idempotency-Key` created before the first
 * attempt. The server (apps/livestock/registration_replay.py) stores the answer under that key, so the
 * same command sent again — after a timeout, a lost answer or days in the queue — returns the first
 * result instead of creating a duplicate. That is what lets an uncertain send be queued safely.
 * Permissions, tenant and business rules are checked again by the server when the command arrives.
 */
export const COMMAND_FEATURE='command-queued' as const;

export function queuedCommandRecord(scope:string,command:QueuedCommand,route:DraftRoute,now:number):DraftRecord{
 return {id:draftId(scope,COMMAND_FEATURE,command.key),scope,feature:COMMAND_FEATURE,context:command.key,formVersion:draftFeatures[COMMAND_FEATURE].version,state:'pending',
  title:command.label,route,payload:JSON.stringify(command),createdAt:now,updatedAt:now};
}

export async function queueCommand(store:DraftStore,scope:string,command:QueuedCommand,route:DraftRoute,now=Date.now()){
 await store.save(queuedCommandRecord(scope,queuedCommandSchema.parse(command),route,now));
}

/** No answer, timeout, server error or offline session: the command may be queued (or resent) with its key. */
export function isConnectionFailure(error:unknown){
 if(error instanceof AuthFailure)return error.key==='offline'||error.key==='network';
 return isAxiosError(error)&&(!error.response||error.response.status>=500);
}

/** Server refusal (4xx) as text to show in the queue, or null when the command should stay pending.
 * The server answers in the organization language (Accept-Language), so its detail is used as is. */
export function commandRefusal(error:unknown):string|null{
 if(error instanceof AuthFailure)return error.key==='unsupported'?'Sem permissão para este lançamento ou registro indisponível.':null;
 if(!isAxiosError(error)||!error.response||error.response.status>=500)return null;
 if(error.response.status===401)return null; // session renewed at the next login; the command waits
 const data=error.response.data as {detail?:unknown;error?:{message?:unknown;detail?:unknown}}|undefined;
 const detail=data?.error?.detail??data?.detail??data?.error?.message;
 const flat=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(flat):value&&typeof value==='object'?Object.values(value).flatMap(flat):[];
 return flat(detail).join(' ').trim()||`O servidor recusou o lançamento (HTTP ${error.response.status}).`;
}

export type CommandSender={sendCommand(command:QueuedCommand,expected?:{userId:string;organizationId:string}):Promise<unknown>;isOffline():boolean};

/** Sends queued commands in creation order once online; stops at the first connection failure. */
export async function flushPendingCommands(controller:CommandSender,store:DraftStore,scope:string){
 let sent=0,conflicts=0;const invalidate=new Set<string>();
 const [,userId,organizationId]=scope.split('|');
 const rows=(await store.list(scope)).filter(record=>record.feature===COMMAND_FEATURE&&record.state==='pending').sort((a,b)=>a.createdAt-b.createdAt);
 for(const record of rows){
  if(controller.isOffline())break;
  let parsed;
  try{parsed=queuedCommandSchema.safeParse(JSON.parse(record.payload));}catch{parsed=null;}
  if(!parsed?.success){await store.save({...record,state:'conflict',updatedAt:Date.now()});conflicts+=1;continue;}
  try{
   await controller.sendCommand(parsed.data,userId&&organizationId?{userId,organizationId}:undefined);
   await store.remove(record.id);sent+=1;parsed.data.invalidate.forEach(key=>invalidate.add(key));
  }catch(error){
   if(isConnectionFailure(error))break; // keep it pending: same key on the next reconnection
   const reason=commandRefusal(error);
   if(reason==null)break;
   await store.save({...record,state:'conflict',payload:JSON.stringify({...parsed.data,error:reason.slice(0,500)}),updatedAt:Date.now()});conflicts+=1;
  }
 }
 return {sent,conflicts,invalidate:[...invalidate]};
}
