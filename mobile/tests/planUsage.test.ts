import test from 'node:test';
import assert from 'node:assert/strict';
import {create,type AxiosAdapter} from 'axios';
import {exceededRows,planUsageSchema,PlanUpgradeStale} from '../src/features/billing/planUsageContracts';
import {createPlanUsageEndpoints} from '../src/services/planUsage';

const row={segment_code:'suinocultura',segment_name:'Suinocultura',metric_label:'matrizes',used:12,limit:10,tier_label:'1 a 10 matrizes',exceeded:true,
 upgrade:{available:true,tier:'4b8f1d1e-7b38-4c1c-9a59-2f7f3e0f8c11',tier_label:'11 a 50 matrizes',limit:50}};
const preview={...row,tier:'4b8f1d1e-7b38-4c1c-9a59-2f7f3e0f8c11',new_tier_label:'11 a 50 matrizes',new_limit:50,billing_cycle:'monthly',months:1,trialing:false,
 current_monthly_total:'39.90',new_monthly_total:'59.90',monthly_difference:'20.00',prorated_amount:'6.45',current_period_total:'46.35',
 remaining_days:10,period_days:31,period_end:'2026-12-14'};
const options=()=>({headers:{}});

test('only segments above the tier ask the producer',()=>{
 const usage=planUsageSchema.parse({results:[row,{...row,segment_code:'pecuaria-leiteira',used:5,exceeded:false,upgrade:null}],can_upgrade:true});
 assert.deepEqual(exceededRows(usage).map(item=>item.segment_code),['suinocultura']);
});
test('the confirmation sends the values shown and surfaces new values when they changed',async()=>{
 const sent:unknown[]=[];
 let status=200;
 const adapter:AxiosAdapter=async config=>{
  sent.push(JSON.parse(String(config.data)));
  if(status===409)return Promise.reject(Object.assign(new Error('conflict'),{isAxiosError:true,response:{status:409,data:{stale:true,preview:{...preview,prorated_amount:'7.10'}}}}));
  return {data:{...preview,invoice:{id:'0d2b8a59-0d6a-4a8c-8b0e-3d4c1f2e5a6b',number:'AG-1',total:'6.45'}},status:200,statusText:'OK',headers:{},config};
 };
 const api=createPlanUsageEndpoints(create({adapter}),options);
 const result=await api.planUpgradeConfirm({access:'x'},'pt-BR',preview as never);
 assert.equal(result.invoice?.total,'6.45');
 assert.deepEqual(sent[0],{segment_code:'suinocultura',tier:preview.tier,prorated_amount:'6.45',confirm:true});
 status=409;
 await assert.rejects(api.planUpgradeConfirm({access:'x'},'pt-BR',preview as never),(error:unknown)=>error instanceof PlanUpgradeStale&&error.preview.prorated_amount==='7.10');
});
