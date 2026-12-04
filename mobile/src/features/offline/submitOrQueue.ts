import type {DraftRoute} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {isConnectionFailure,queueCommand,type QueuedCommand} from './commandOutbox';

export type SubmitOutcome<T>={kind:'sent';result:T}|{kind:'queued'};
type Controller={isOffline():boolean;goOffline():Promise<boolean>};

/**
 * Registration screens: send now, or keep the command in the device queue when there is no connection.
 * Offline session → queued directly. Online but the request got no answer (signal lost in the field) →
 * queued with the SAME key and the app switches to offline; if that first attempt did reach the server,
 * the resend returns its stored answer, so nothing is recorded twice. A refusal (4xx) is rethrown for the form.
 */
export async function submitOrQueue<T>({controller,store,scope,command,route,send}:{controller:Controller;store:DraftStore;scope:string|null;command:QueuedCommand;route:DraftRoute;send:()=>Promise<T>}):Promise<SubmitOutcome<T>>{
 if(controller.isOffline()){
  if(!scope)throw new Error('offline-without-scope');
  await queueCommand(store,scope,command,route);return {kind:'queued'};
 }
 try{return {kind:'sent',result:await send()};}
 catch(error){
  if(!scope||!isConnectionFailure(error))throw error;
  await queueCommand(store,scope,command,route);void controller.goOffline();
  return {kind:'queued'};
 }
}
