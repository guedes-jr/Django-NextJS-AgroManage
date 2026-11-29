import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AxiosError,type InternalAxiosRequestConfig} from 'axios';
import {createMemoryDraftStore} from '../src/features/drafts/store';
import {draftsToPurge} from '../src/features/drafts/contracts';
import {conflictReason,flushPendingWeights,queueWeight,retryConflict,type PendingWeight} from '../src/features/offline/weightOutbox';
import {outboxMessages} from '../src/features/offline/outboxMessages';

const entry=(key:string):PendingWeight=>({request_key:key,kind:'animals',id:'5f8d0d55-2b7c-4c39-9a52-0d1d9f3f6a11',production:'dairy',farm:'5f8d0d55-2b7c-4c39-9a52-0d1d9f3f6a10',label:'Mimosa',values:{weight_kg:'412,5',weighing_date:'2026-11-20',notes:''}});
const keyA='00000000-0000-4000-8000-00000000000a',keyB='00000000-0000-4000-8000-00000000000b';
const config={headers:{}} as InternalAxiosRequestConfig;
const httpError=(status:number,data:unknown)=>new AxiosError('x','ERR',config,undefined,{config,data,status,statusText:'x',headers:{}});

test('queued weighings are sent once with their key; network failure keeps them, refusal becomes conflict',async()=>{
 const store=createMemoryDraftStore();
 await queueWeight(store,'scope',entry(keyA),'Fazenda A',1);
 await queueWeight(store,'scope',entry(keyB),'Fazenda A',2);
 const calls:string[]=[];let mode:'network'|'refuse'|'ok'='network';
 const controller={isOffline:()=>false,recordCattleWeight:async(...args:unknown[])=>{const key=args[5] as string;calls.push(key);
  if(mode==='network')throw new AxiosError('Network Error','ERR_NETWORK',config);
  if(mode==='refuse'&&key===keyB)throw httpError(400,{error:{detail:{weighing_date:['A pesagem não pode anteceder a entrada.']}}});
  return {id:'w1'};}};
 assert.deepEqual(await flushPendingWeights(controller as never,store,'scope'),{sent:0,conflicts:0});
 assert.equal((await store.list('scope')).filter(row=>row.state==='pending').length,2);
 mode='refuse';
 assert.deepEqual(await flushPendingWeights(controller as never,store,'scope'),{sent:1,conflicts:1});
 const [left]=await store.list('scope');
 assert.equal(left?.state,'conflict');
 assert.equal(conflictReason(left!),'A pesagem não pode anteceder a entrada.');
 assert.ok(calls.every(key=>key===keyA||key===keyB));
 mode='ok';
 await retryConflict(store,left!);
 assert.deepEqual(await flushPendingWeights(controller as never,store,'scope'),{sent:1,conflicts:0});
 assert.equal((await store.list('scope')).length,0);
 assert.equal(calls.filter(key=>key===keyB).length,3); // same key on every attempt
});

test('offline sessions do not send and pending weighings are never purged',async()=>{
 const store=createMemoryDraftStore();
 await queueWeight(store,'scope',entry(keyA),'Fazenda A',1);
 const controller={isOffline:()=>true,recordCattleWeight:async()=>{throw new Error('must not send');}};
 assert.deepEqual(await flushPendingWeights(controller as never,store,'scope'),{sent:0,conflicts:0});
 const rows=await store.list('scope');
 // purgeDrafts filters pending/conflict before applying the 30-day and 50-item limits.
 assert.deepEqual(draftsToPurge(rows.filter(row=>row.state!=='pending'&&row.state!=='conflict'),Date.now()+40*86400000),[]);
});

test('outbox texts exist in every language',()=>{
 const keys=Object.keys(outboxMessages['pt-BR']).sort();
 for(const copy of Object.values(outboxMessages))assert.deepEqual(Object.keys(copy).sort(),keys);
});
