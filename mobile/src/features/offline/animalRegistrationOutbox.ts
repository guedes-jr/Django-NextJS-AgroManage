import {isAxiosError} from 'axios';
import {z} from 'zod';
import type {SessionController} from '../auth/sessionController';
import {animalInputSchema,productionSchema,type AnimalInput,type Production} from '../cattle/contracts';
import {draftId} from '../drafts/contracts';
import type {DraftStore} from '../drafts/store';
import {AuthFailure} from '../../services/authApi';

const feature='cattle-animal-queued' as const;
const envelope=z.object({key:z.uuid(),farm:z.uuid(),production:productionSchema,day:z.iso.date(),values:z.unknown()});

export async function queueAnimalRegistration(store:DraftStore,scope:string,key:string,production:Production,farm:{id:string;name:string},day:string,values:AnimalInput){
 const now=Date.now();
 await store.save({
  id:draftId(scope,feature,key),scope,feature,context:key,formVersion:1,state:'pending',
  title:values.identifier,route:{pathname:'/cattle/[production]',params:{production},farm:{id:farm.id,name:farm.name}},
  payload:JSON.stringify({key,production,farm:farm.id,day,values}),createdAt:now,updatedAt:now,
 });
}

export async function flushAnimalRegistrations(controller:Pick<SessionController,'saveCattleAnimal'|'getSnapshot'>,store:DraftStore,scope:string){
 let changed=0;
 const [,userId,organizationId]=scope.split('|');
 for(const record of await store.list(scope)){
  if(record.feature!==feature||record.state!=='pending')continue;
  const state=controller.getSnapshot();
  if(state.status!=='signedIn'||state.offline||state.session.user.id!==userId||state.session.organization.id!==organizationId)break;
  try{
   const entry=envelope.parse(JSON.parse(record.payload));
   const values=animalInputSchema(entry.day).parse(entry.values);
   await controller.saveCattleAnimal(values,entry.production,entry.farm,undefined,entry.key,{userId,organizationId});
   await store.remove(record.id);
  }catch(error){
   const status=isAxiosError(error)?error.response?.status:undefined;
   if(!(error instanceof z.ZodError)&&!(error instanceof SyntaxError)
    &&!(error instanceof AuthFailure&&error.key==='unsupported')&&![400,403,409,422].includes(status??0))break;
   await store.save({...record,state:'conflict',updatedAt:Date.now()});
  }
  changed++;
 }
 return changed;
}
