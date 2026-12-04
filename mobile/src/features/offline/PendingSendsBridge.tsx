import {useEffect,useRef} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {draftStore,useDraftScope} from '../drafts/useLocalDraft';
import {notifyDrafts} from '../drafts/store';
import {flushPendingWeights} from './weightOutbox';
import {flushPendingInspections} from './inspectionOutbox';
import {flushPendingMilk} from './milkOutbox';
import {flushPendingFeeding} from './feedingOutbox';
import {flushPendingCollectiveWeighings} from './collectiveWeighingOutbox';
import {flushAnimalRegistrations} from './animalRegistrationOutbox';
import {flushPendingCommands} from './commandOutbox';

/** Sends weighings and field inspections waiting for a connection as soon as the session is online again. */
export function PendingSendsBridge(){
 const {state,controller}=useAuth();const scope=useDraftScope();const client=useQueryClient();
 const online=state.status==='signedIn'&&!state.offline;const running=useRef(false);
 useEffect(()=>{
  if(!online||!scope||running.current)return;
  running.current=true;
  void Promise.all([flushPendingWeights(controller,draftStore,scope),flushPendingInspections(controller,draftStore,scope),flushPendingMilk(controller,draftStore,scope),flushPendingFeeding(controller,draftStore,scope),flushPendingCollectiveWeighings(controller,draftStore,scope),flushAnimalRegistrations(controller,draftStore,scope),flushPendingCommands(controller,draftStore,scope)]).then(([weights,inspections,milk,feeding,group,registrations,commands])=>{
   for(const key of commands.invalidate)void client.invalidateQueries({queryKey:[key]});
   if(commands.sent||commands.conflicts)notifyDrafts();
   if(group.sent)for(const key of ['cattle-managements','cattle-management'])void client.invalidateQueries({queryKey:[key]});
   if(feeding.sent){for(const key of ['feeding','feeding-batch','feeding-deliveries','inventory','inventory-summary'])void client.invalidateQueries({queryKey:[key]});}
   if(milk.sent){void client.invalidateQueries({queryKey:['milk-list']});void client.invalidateQueries({queryKey:['milk-summary']});}
   if(inspections.sent)void client.invalidateQueries({queryKey:['inspections']});
   const result={sent:weights.sent+inspections.sent+milk.sent+feeding.sent+group.sent,conflicts:weights.conflicts+inspections.conflicts+milk.conflicts+feeding.conflicts+group.conflicts};
   if(result.sent||result.conflicts||registrations){notifyDrafts();void client.invalidateQueries({queryKey:['cattle']});void client.invalidateQueries({queryKey:['cattle-detail']});void client.invalidateQueries({queryKey:['cattle-history']});void client.invalidateQueries({queryKey:['cattle-overview']});}
  }).catch(()=>{}).finally(()=>{running.current=false;});
 },[online,scope,controller,client]);
 return null;
}
