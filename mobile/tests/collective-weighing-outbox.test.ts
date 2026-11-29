import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AxiosError,AxiosHeaders} from 'axios';
import {flushPendingCollectiveWeighings,pendingCollectiveWeighingRecord} from '../src/features/offline/collectiveWeighingOutbox';

const id=(n:number)=>`3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5${n}`;
const input={farm:id(1),production:'beef' as const,date:'2026-11-29',description:'Pesagem do lote',responsible:'',notes:'',entries:[{animal:id(2),animal_version:'2026-11-29T08:00:00+00:00',weight_kg:'412.5'}]};
const memory=(record:ReturnType<typeof pendingCollectiveWeighingRecord>)=>{const saved=new Map([[record.id,record]]);return {saved,store:{list:async()=>[...saved.values()],save:async(row:typeof record)=>{saved.set(row.id,row);},remove:async(key:string)=>{saved.delete(key);}}};};

test('queued collective weighing is sent once online',async()=>{
 const {saved,store}=memory(pendingCollectiveWeighingRecord('s',{key:id(3),input,label:'Pesagem'},1));
 const result=await flushPendingCollectiveWeighings({createWeighing:async()=>({id:'w'}) as never,isOffline:()=>false},store as never,'s');
 assert.deepEqual(result,{sent:1,conflicts:0});assert.equal(saved.size,0);
});

test('a version refusal after an earlier send becomes a conflict instead of a duplicate',async()=>{
 const {saved,store}=memory(pendingCollectiveWeighingRecord('s',{key:id(4),input,label:'Pesagem'},1));
 const refused=new AxiosError('conflict',undefined,undefined,undefined,{status:409,statusText:'',headers:{},config:{headers:new AxiosHeaders()},data:{detail:'O animal mudou.'}});
 const result=await flushPendingCollectiveWeighings({createWeighing:async()=>{throw refused;},isOffline:()=>false},store as never,'s');
 assert.deepEqual(result,{sent:0,conflicts:1});assert.equal([...saved.values()][0]?.state,'conflict');
});
