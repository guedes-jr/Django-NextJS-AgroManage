import assert from 'node:assert/strict';
import {test} from 'node:test';
import {flushPendingFeeding,pendingFeedingRecord} from '../src/features/offline/feedingOutbox';

const id=(n:number)=>`3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5${n}`;
test('queued feeding is sent with its request key and reconcile on',async()=>{
 const command={production:'beef' as const,farm:id(1),batch:id(2),item:id(3),formula:null,date:'2026-11-29',quantity_kg:'120.00',notes:'',request_key:id(4)};
 const record=pendingFeedingRecord('s',{command,label:'Ração'},1);
 const saved=new Map([[record.id,record]]);
 const store={list:async()=>[...saved.values()],save:async(row:typeof record)=>{saved.set(row.id,row);},remove:async(key:string)=>{saved.delete(key);}};
 const calls:[unknown,unknown][]=[];
 const result=await flushPendingFeeding({saveDailyFeeding:async(value:unknown,reconcile:unknown)=>{calls.push([value,reconcile]);return {id:'r'} as never;},isOffline:()=>false},store as never,'s');
 assert.deepEqual(result,{sent:1,conflicts:0});
 assert.equal((calls[0]?.[0] as {request_key:string}).request_key,id(4));
 assert.equal(calls[0]?.[1],true);
 assert.equal(saved.size,0);
});
