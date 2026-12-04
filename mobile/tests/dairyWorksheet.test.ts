import assert from 'node:assert/strict';
import {test} from 'node:test';
import {create,type AxiosAdapter} from 'axios';
import {createAuthApi} from '../src/services/authApi';
import {worksheetCommandSchema,worksheetDecimal} from '../src/features/milk/dairyWorksheetContracts';

const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const route={farm:uuid(1),animal:uuid(2),date:'2026-12-01'};
const fields={morning:'10.25',afternoon:'8',evening:'0',discarded_liters:'0',discard_reason:'',notes:'',
 oxytocin_ml:'0.5',feeds:[{slot:'silage',item:uuid(3),quantity_kg:'5'}]};
const base={...fields,expected_version:'a'.repeat(64)};
const tank={id:uuid(6),name:'Fazenda'};
const command=worksheetCommandSchema.parse({mode:'individual',farm:route.farm,date:route.date,tank:tank.id,request_key:uuid(4),
 rows:[{...base,animal:route.animal,remove:false}]});
const token={access:'fake',refresh:'fake'};

test('combined commands reject discards above produced volume and repeated feed slots',()=>{
 const row=command.rows[0];
 for(const change of [{discarded_liters:'20',discard_reason:'Carência'},{discarded_liters:'1',discard_reason:''},{feeds:[row.feeds[0],row.feeds[0]]}]){
  assert.equal(worksheetCommandSchema.safeParse({...command,rows:[{...row,...change}]}).success,false);
 }
});

test('an animal worksheet only accepts a row belonging to the exact selected animal and farm',async()=>{
 let animal=route.animal;
 const adapter:AxiosAdapter=async config=>{
  assert.deepEqual(config.params,{...route,page_size:1});
  return {config,status:200,statusText:'OK',headers:{},data:{farm:route.farm,date:route.date,aggregate_mode:false,products:[],tanks:[tank],
   results:[{...base,id:animal,farm:route.farm,identifier:'001',name:'Mel',farm_name:'Fazenda',recorded:true}]}};
 };
 const api=createAuthApi('https://example.invalid/api/v1/',create({adapter}));
 const sheet=await api.dairyWorksheet(token,'pt-BR',route);
 assert.equal(sheet.results[0]?.id,animal);
 assert.deepEqual(sheet.tanks,[tank]);
 animal=uuid(5);
 await assert.rejects(api.dairyWorksheet(token,'pt-BR',route),/worksheet scope/);
});

test('worksheet reconciliation uses the original farm and request key and rejects another receipt',async()=>{
 let key=command.request_key;
 const adapter:AxiosAdapter=async config=>{
  if(config.method==='post')assert.deepEqual(JSON.parse(config.data),command);
  else assert.equal(config.url,`livestock/cattle/dairy-worksheet/${command.farm}/${command.request_key}/`);
  return {config,status:200,statusText:'OK',headers:{},data:{saved:true,animals:1,received_liters:'0.00',farm:route.farm,date:route.date,request_key:key}};
 };
 const api=createAuthApi('https://example.invalid/api/v1/',create({adapter}));
 assert.equal(worksheetDecimal(' 10,25 '),'10.25');
 await api.saveDairyWorksheet(token,'pt-BR',command);
 await api.reconcileDairyWorksheet(token,'pt-BR',command);
 key=uuid(5);
 await assert.rejects(api.reconcileDairyWorksheet(token,'pt-BR',command),/worksheet receipt scope/);
});

test('an existing pending submission without a tank keeps its original payload',()=>{
 assert.deepEqual(worksheetCommandSchema.parse({...command,tank:null}),{...command,tank:null});
});
