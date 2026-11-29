import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canReadWeeklySummary,weeklySummarySchema} from '../src/features/reports/weeklySummaryContracts';
import {weeklySummaryMessages} from '../src/features/reports/weeklySummaryMessages';

test('weekly summary contract and access',()=>{
 const parsed=weeklySummarySchema.parse({period:{start:'2026-11-16',end:'2026-11-22',previous_start:'2026-11-09',previous_end:'2026-11-15'},farm:null,notices:[],
  production:[{activity:'milk',unit:'L',current:'770',previous:'700',change_percent:10}],consumption:[],
  occurrences:{new:1,open:2,items:[{id:'o1',date:'2026-11-18',description:'Cerca caída',responsible:null}]},
  purchases:{low_stock:[],low_stock_total:0,payables:[]},overdue_tasks:{total:0,items:[]}});
 assert.equal(parsed.production[0]?.change_percent,10);
 assert.equal(canReadWeeklySummary('manager'),true);
 assert.equal(canReadWeeklySummary('operator'),false);
});
test('weekly summary texts exist in every language',()=>{
 const keys=Object.keys(weeklySummaryMessages['pt-BR']).sort();
 for(const copy of Object.values(weeklySummaryMessages))assert.deepEqual(Object.keys(copy).sort(),keys);
});

test('planned purchase quick dates use the local calendar and messages exist',async()=>{
 const {plannedDate}=await import('../src/features/reports/weeklySummaryContracts');
 const {weeklySummaryMessages}=await import('../src/features/reports/weeklySummaryMessages');
 assert.equal(plannedDate(7,new Date(2026,11,28)),'2027-01-04');
 for(const language of ['pt-BR','en','es','pt-PT'] as const)assert.ok(weeklySummaryMessages[language].plan&&weeklySummaryMessages[language].planFailed);
});
