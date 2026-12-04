import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AxiosError,AxiosHeaders} from 'axios';
import {AuthFailure} from '../src/services/authApi';
import {flushPendingCommands,isQueueablePath,queuedCommandRecord,queuedCommandSchema,type QueuedCommand} from '../src/features/offline/commandOutbox';
import {submitOrQueue} from '../src/features/offline/submitOrQueue';
import {offlineLookup} from '../src/features/veterinary/launchContracts';
import type {DraftRecord} from '../src/features/drafts/contracts';

const id=(n:number)=>`3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5${n}`;
const route={pathname:'/veterinary/launch',params:{},farm:null};
const command=(n:number,patch:Partial<QueuedCommand>={}):QueuedCommand=>queuedCommandSchema.parse({key:id(n),path:'veterinary/procedures/',body:{animal:`A${n}`},label:`A${n}`,invalidate:['vet-animals'],...patch});
function memory(rows:DraftRecord[]=[]){
 const saved=new Map(rows.map(row=>[row.id,row]));
 return {saved,store:{list:async()=>[...saved.values()],save:async(row:DraftRecord)=>{saved.set(row.id,row);},remove:async(key:string)=>{saved.delete(key);},get:async()=>null,removeScope:async()=>0}};
}
const httpError=(status:number|null,data:unknown={})=>{
 const error=new AxiosError('x');if(status!=null)error.response={status,data,statusText:'',headers:{},config:{headers:new AxiosHeaders()}};return error;
};

test('only allowlisted relative paths can be queued',()=>{
 assert.equal(isQueueablePath('veterinary/procedures/'),true);
 assert.equal(isQueueablePath(`veterinary/animals/${id(1)}/quick/`),true);
 assert.equal(isQueueablePath('livestock/health/records/'),true);
 assert.equal(isQueueablePath('tasks/'),true);
 for(const bad of ['https://evil.example/tasks/','../tasks/','finance/transactions/','tasks/1/'])assert.equal(isQueueablePath(bad),false,bad);
 assert.throws(()=>command(1,{path:'finance/transactions/'}));
});

test('queued commands are sent oldest first with their key; a refusal goes to review, the rest keeps going',async()=>{
 const {saved,store}=memory([queuedCommandRecord('s',command(2),route,20),queuedCommandRecord('s',command(1),route,10),queuedCommandRecord('s',command(3),route,30)]);
 const sent:string[]=[];
 const result=await flushPendingCommands({isOffline:()=>false,sendCommand:async c=>{sent.push(c.key);if(c.key===id(2))throw httpError(400,{error:{detail:{animal:['Animal em outro cliente.']}}});return {};}},store as never,'s');
 assert.deepEqual(sent,[id(1),id(2),id(3)]);
 assert.deepEqual({sent:result.sent,conflicts:result.conflicts,invalidate:result.invalidate},{sent:2,conflicts:1,invalidate:['vet-animals']});
 const left=[...saved.values()];
 assert.equal(left.length,1);
 assert.equal(left[0]?.state,'conflict');
 assert.match(left[0]?.payload??'',/Animal em outro cliente/);
});

test('no answer or server error keeps the command pending (same key next time)',async()=>{
 for(const failure of [httpError(null),httpError(502),new AuthFailure('network'),httpError(401)]){
  const {saved,store}=memory([queuedCommandRecord('s',command(1),route,1),queuedCommandRecord('s',command(2),route,2)]);
  let calls=0;
  const result=await flushPendingCommands({isOffline:()=>false,sendCommand:async()=>{calls+=1;throw failure;}},store as never,'s');
  assert.deepEqual([result.sent,result.conflicts,calls],[0,0,1]);
  assert.deepEqual([...saved.values()].map(row=>row.state),['pending','pending']);
 }
});

test('submitOrQueue: offline queues, lost answer queues with the same key and goes offline, refusal is rethrown',async()=>{
 let offline=true;let wentOffline=0;
 const controller={isOffline:()=>offline,goOffline:async()=>{wentOffline+=1;offline=true;return true;}};
 const first=memory();
 assert.deepEqual(await submitOrQueue({controller,store:first.store as never,scope:'s',command:command(1),route,send:async()=>{throw new Error('must not send');}}),{kind:'queued'});
 assert.equal([...first.saved.values()][0]?.context,id(1));

 offline=false;const lost=memory();
 assert.deepEqual(await submitOrQueue({controller,store:lost.store as never,scope:'s',command:command(2),route,send:async()=>{throw httpError(null);}}),{kind:'queued'});
 assert.equal([...lost.saved.values()][0]?.context,id(2));
 assert.equal(wentOffline,1);

 offline=false;const refused=memory();
 await assert.rejects(submitOrQueue({controller,store:refused.store as never,scope:'s',command:command(3),route,send:async()=>{throw httpError(400,{detail:'x'});}}));
 assert.equal(refused.saved.size,0);
 assert.deepEqual(await submitOrQueue({controller,store:refused.store as never,scope:'s',command:command(4),route,send:async()=>'ok'}),{kind:'sent',result:'ok'});
});

test('offline vet lookup uses the last known state of the saved list',()=>{
 const client=id(9);
 const row=(identifier:string,status:string,next:{code:string;day:number|null;date:string|null})=>({id:id(identifier.length),client,client_name:'Manuel',farm_name:'',identifier,name:'',category:'vaca_parida' as const,status:status as never,next:next as never,deadline:'week' as const,procedures_count:2,last:null});
 const animals=[row('101','protocol',{code:'alert_removal',day:8,date:'2026-12-05'}),row('22','inseminated',{code:'ultrasound',day:null,date:'2026-12-30'})];
 const removal=offlineLookup(animals,client,' 101 ');
 assert.equal(removal.found,true);
 assert.deepEqual(removal.found&&removal.pending_step,{kind:'removal',day:8,date:'2026-12-05'});
 const inseminated=offlineLookup(animals,client,'22');
 assert.equal(inseminated.found&&inseminated.status,'inseminated');
 assert.equal(inseminated.found&&inseminated.pending_step,null);
 assert.deepEqual(offlineLookup(animals,id(8),'101'),{found:false});
 assert.deepEqual(offlineLookup(animals,client,'999'),{found:false});
});

test('offline exam picker answers from the downloaded herds',async()=>{
 const {clinicAnimalsFromBundles}=await import('../src/features/clinic/offlineAnimals');
 const farmA=id(1),farmB=id(2);
 const bundle=(farm:string,dataset:string,rows:Record<string,unknown>[])=>({dataset:dataset as never,farm,updatedAt:1,rows,details:{},truncated:false});
 const bundles=[
  bundle(farmA,'herd:dairy:animals',[{id:id(3),identifier:'V-10',farm:farmA,farm_name:'Sede'},{id:id(4),identifier:'V-2',farm:farmA,farm_name:'Sede'}]),
  bundle(farmB,'herd:beef:animals',[{id:id(5),identifier:'Nelore 7',farm:farmB,farm_name:'Retiro'}]),
  bundle(farmA,'herd:dairy:batches',[{id:id(6),batch_code:'L1'}]),
 ];
 const query=(patch:Record<string,unknown>={})=>({kind:'health' as const,page:1,search:'',species:'',start:'',end:'',...patch});
 assert.deepEqual(clinicAnimalsFromBundles(bundles,query()).results.map(a=>a.identifier),['Nelore 7','V-2','V-10']);
 assert.deepEqual(clinicAnimalsFromBundles(bundles,query({farm:farmA,search:'v-1'})).results.map(a=>a.identifier),['V-10']);
 assert.equal(clinicAnimalsFromBundles(bundles,query({animal:id(5)})).results[0]?.species,'bovinos');
 assert.equal(clinicAnimalsFromBundles(bundles,query({species:'suinos'})).count,0);
});
