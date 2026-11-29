import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AxiosError,AxiosHeaders} from 'axios';
import {flushPendingMilk,pendingMilkRecord} from '../src/features/offline/milkOutbox';

const farm='7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d',animal='3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c';
const memory=()=>{const saved=new Map<string,ReturnType<typeof pendingMilkRecord>>();return {saved,store:{list:async()=>[...saved.values()],save:async(row:ReturnType<typeof pendingMilkRecord>)=>{saved.set(row.id,row);},remove:async(key:string)=>{saved.delete(key);}}};};
const entry=(key:string)=>({key,command:{mode:'individual' as const,date:'2026-11-28',farm,animal,session:'morning' as const},values:{liters:'12,5',discarded_liters:'0',discard_reason:'',notes:''},label:'V-1'});

test('queued milk is sent once online and removed from the queue',async()=>{
 const {saved,store}=memory();const record=pendingMilkRecord('s',entry('9b2f1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c'),1);saved.set(record.id,record);
 const calls:unknown[]=[];
 const result=await flushPendingMilk({saveMilk:async(command:unknown,values:unknown)=>{calls.push([command,values]);return {} as never;},isOffline:()=>false},store as never,'s');
 assert.deepEqual(result,{sent:1,conflicts:0});assert.equal(saved.size,0);assert.equal(calls.length,1);
});

test('a duplicate refused by the server becomes a conflict, network failure keeps it pending',async()=>{
 const {saved,store}=memory();const record=pendingMilkRecord('s',entry('1b2f1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c'),1);saved.set(record.id,record);
 const network=new AxiosError('down');
 assert.deepEqual(await flushPendingMilk({saveMilk:async()=>{throw network;},isOffline:()=>false},store as never,'s'),{sent:0,conflicts:0});
 assert.equal([...saved.values()][0]?.state,'pending');
 const refused=new AxiosError('bad',undefined,undefined,undefined,{status:400,statusText:'',headers:{},config:{headers:new AxiosHeaders()},data:{detail:'Já existe ordenha nesta sessão.'}});
 assert.deepEqual(await flushPendingMilk({saveMilk:async()=>{throw refused;},isOffline:()=>false},store as never,'s'),{sent:0,conflicts:1});
 assert.equal([...saved.values()][0]?.state,'conflict');
});
