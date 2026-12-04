import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {SessionController} from '../src/features/auth/sessionController';
import type {DraftRecord} from '../src/features/drafts/contracts';
import type {DraftStore} from '../src/features/drafts/store';
import {flushAnimalRegistrations,queueAnimalRegistration} from '../src/features/offline/animalRegistrationOutbox';

test('a native registration survives a network error and reuses its key on reconnect',async()=>{
 const records=new Map<string,DraftRecord>();
 const store={
  save:async(record:DraftRecord)=>{records.set(record.id,record);},
  list:async()=>[...records.values()],
  remove:async(id:string)=>{records.delete(id);},
 } as unknown as DraftStore;
 const key='30000000-0000-4000-8000-000000000003';
 const farm={id:'40000000-0000-4000-8000-000000000004',name:'Fazenda'};
 const today='2026-12-04';
 const scope='api|owner|org';
 const values={identifier:'V1',name:'Vaca',gender:'F' as const,category:'Vaca' as const,
  birth_date:'',entry_date:today,notes:'',breed_name_input:'',initial_weight_kg:''};
 await queueAnimalRegistration(store,scope,key,'dairy',farm,today,values);
 const calls:unknown[][]=[];
 let user='other',fail=true;
 const controller={
  getSnapshot:()=>({status:'signedIn',session:{user:{id:user},organization:{id:'org'}}}),
  saveCattleAnimal:async(...args:unknown[])=>{calls.push(args);if(fail)throw new Error('offline');return {};},
 } as unknown as Pick<SessionController,'getSnapshot'|'saveCattleAnimal'>;
 assert.equal(await flushAnimalRegistrations(controller,store,scope),0);
 assert.equal(calls.length,0);
 user='owner';
 assert.equal(await flushAnimalRegistrations(controller,store,scope),0);
 assert.equal(records.size,1);
 fail=false;
 assert.equal(await flushAnimalRegistrations(controller,store,scope),1);
 assert.equal(records.size,0);
 assert.deepEqual(calls[0],calls[1]);
 assert.equal(calls[1]?.[4],key);
});
