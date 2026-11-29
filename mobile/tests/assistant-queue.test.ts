import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isAxiosError} from 'axios';
import {createAssistantEndpoints} from '../src/services/assistantApi';

const conv='3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c',question='7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d',answer='9b2f1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c';
const quota={enabled:true,limit:5,used:1,remaining:4,period_start:'2026-11-01',renews_at:'2026-12-01'};
const fake=(polls:unknown[])=>({post:async()=>({status:202,data:{message:{id:question},pending:true}}),get:async()=>({data:polls.shift()})}) as never;
const options=()=>({headers:{}});

test('queued question polls until the answer arrives',async()=>{
 const api=createAssistantEndpoints(fake([{status:'pending',error_code:'',message:null,quota},{status:'completed',error_code:'',message:{id:answer,role:'assistant',content:'Ok',status:'completed',created_at:'2026-11-29T10:00:00Z'},quota}]),options);
 const result=await api.askAi({access:'t'},'pt-BR',conv,'Como irrigar?',async()=>{});
 assert.equal(result.message.content,'Ok');
});

test('queued failure becomes an HTTP-like error with the server detail',async()=>{
 const api=createAssistantEndpoints(fake([{status:'failed',error_code:'timeout',detail:'Demorou demais.',blocked:false,message:null,quota}]),options);
 await assert.rejects(api.askAi({access:'t'},'pt-BR',conv,'Como irrigar?',async()=>{}),(error:unknown)=>isAxiosError(error)&&error.response?.status===503&&(error.response.data as {detail:string}).detail==='Demorou demais.');
});
