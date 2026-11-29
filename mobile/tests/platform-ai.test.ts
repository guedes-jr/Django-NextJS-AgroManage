import assert from 'node:assert/strict';
import {test} from 'node:test';
import {aiOperationsSchema} from '../src/features/platform/contracts';
import {platformMessages} from '../src/features/platform/messages';

test('platform AI card accepts the operations snapshot and ignores extra panel fields',()=>{
 const rate={total:4,completed:3,rate:75};
 const value=aiOperationsSchema.parse({flows:[{flow:'assistant',last_answer:null,success:{hour:rate,day:rate,week:rate},latency_ms:{p50:900,p95:null,sample:3},unanswered:{timeout:1}}],
  alerts:[{code:'auth_or_balance',severity:'critical',message:'x'}],providers:[],routing_plan:{}});
 assert.equal(value.flows[0]?.success.day.rate,75);
 assert.throws(()=>aiOperationsSchema.parse({flows:[{flow:'other'}],alerts:[]}));
});

test('platform AI card texts exist in the four languages',()=>{
 for(const language of ['pt-BR','en','es','pt-PT'] as const)for(const key of ['aiTitle','aiAssistant','aiSupport','aiSuccess','aiLast','aiNone','aiNoAlerts','aiWeb'] as const)assert.ok(platformMessages[language][key]);
});
