import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inspectionInputSchema,qrFailure,qrTargetSchema,tankDestination,tokenFromCode} from '../src/features/qr/contracts';
import {qrMessages} from '../src/features/qr/messages';

const id='3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c',farm='7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d';

test('QR reading accepts only label addresses or bare tokens',()=>{
 assert.equal(tokenFromCode('https://app.example.com/q/AbC_123-xyzTOKEN'),'AbC_123-xyzTOKEN');
 assert.equal(tokenFromCode('https://app.example.com/q/AbC_123-xyzTOKEN/?x=1'),'AbC_123-xyzTOKEN');
 assert.equal(tokenFromCode('  AbC_123-xyzTOKEN '),'AbC_123-xyzTOKEN');
 assert.equal(tokenFromCode('https://evil.example.com/login?next=/q/'),null);
 assert.equal(tokenFromCode('WIFI:S:rede;T:WPA;P:senha;;'),null);
});

test('QR server answers become explained failures',()=>{
 assert.deepEqual([410,409,403,404,500].map(code=>qrFailure(code)),['revoked','inactive','forbidden','unknown','error']);
 assert.equal(qrFailure(null,true),'offline');
});

test('QR tank opens the tank detail and inspections require notes on problems',()=>{
 const target=qrTargetSchema.parse({id,kind:'tank',object_id:id,label:'T1',status:'active',name:'T1',farm:{id:farm,name:'F'},actions:['tank_temperature'],production:null});
 assert.deepEqual(tankDestination(target),{pathname:'/milk/tank',params:{id,farm}});
 const base={kind:'asset',object_id:id,result:'failure',notes:'',date:'2026-11-28',request_key:id} as const;
 assert.equal(inspectionInputSchema.safeParse(base).success,false);
 assert.equal(inspectionInputSchema.safeParse({...base,notes:'Vazamento'}).success,true);
 assert.equal(inspectionInputSchema.safeParse({...base,result:'ok'}).success,true);
});

test('QR messages exist in the four languages',()=>{
 const keys=Object.keys(qrMessages['pt-BR']).sort();
 for(const language of ['en','es','pt-PT'] as const)assert.deepEqual(Object.keys(qrMessages[language]).sort(),keys);
});

test('QR inspection queued offline keeps the request key and becomes a pending send',async()=>{
 const {pendingInspectionRecord,flushPendingInspections}=await import('../src/features/offline/inspectionOutbox');
 const input={kind:'batch' as const,object_id:id,result:'attention' as const,notes:'Bebedouro vazio',date:'2026-11-28',request_key:'9b2f1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c'};
 const record=pendingInspectionRecord('scope',{input,label:'Lote A',farm:{id:farm,name:'F'}},1);
 assert.equal(record.state,'pending');
 const saved=new Map([[record.id,record]]);
 const store={list:async()=>[...saved.values()],save:async(row:typeof record)=>{saved.set(row.id,row);},remove:async(key:string)=>{saved.delete(key);}};
 const calls:unknown[]=[];
 const result=await flushPendingInspections({recordInspection:async(value:unknown)=>{calls.push(value);return {} as never;},isOffline:()=>false},store as never,'scope');
 assert.deepEqual(result,{sent:1,conflicts:0});
 assert.equal((calls[0] as {request_key:string}).request_key,input.request_key);
 assert.equal(saved.size,0);
});
