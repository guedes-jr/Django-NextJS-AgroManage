import test from 'node:test';
import assert from 'node:assert/strict';
import {create,type AxiosAdapter} from 'axios';
import {createAuthApi} from '../src/services/authApi';
import {dairyReportSchema} from '../src/features/reports/contracts';
import {dairyReportContent} from '../src/features/reports/dairyReportContent';
import {dairyReportCsv,dairyReportHtml} from '../src/features/reports/dairyReportExport';

const farm='c359597e-38c9-4b55-aa91-66240a82420d';
const tokens={access:'token',refresh:'refresh'};
const header={animals:2,lactating:1,pregnant:1,cows:2,pregnant_cows:1,pregnancy_rate:'50.0',period:{start:'2026-11-04',end:'2026-12-03',days:30}};
const cow={id:'a4d2d9de-fbb8-47f8-a630-c253cdbad1b8',identifier:'V1',name:'Dália',category:'Vaca',situation:'lactating_open',
 batch:'',breed:'',expected_birth:null,age:{years:3,months:2},on_farm:null,calvings:1,dim:25,milk_today:'22.00',open_days:null,inseminations:1};

test('dairy report sends the selected farm, period, cow filters and page and rejects a response from another tab',async()=>{
 let tab='vacas';
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,'livestock/cattle/dairy-reports/vacas/');
  assert.deepEqual(config.params,{farm,period:'30',search:'Dália',filter:'lactating',order:'milk',page:2});
  return {data:{tab,header,tiles:{cows:2},count:26,page:2,next:false,results:[cow]},status:200,statusText:'OK',headers:{},config};
 };
 const api=createAuthApi('https://example.test/api/v1/',create({adapter}));
 const params={farm,period:'30',search:'Dália',filter:'lactating',order:'milk',page:2} as const;
 const report=await api.dairyReport(tokens,'pt-BR','vacas',params);
 assert.equal(report.tab,'vacas');
 assert.equal(dairyReportContent(report,'pt-BR').sections[0]?.rows[0]?.[0],'Dália · V1');
 tab='rebanho';
 await assert.rejects(api.dairyReport(tokens,'pt-BR','vacas',params));
});

test('monthly milk costs are sent to the selected farm with normalized decimal amounts',async()=>{
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,'livestock/cattle/dairy-reports/custo/');
  assert.equal(config.method,'post');
  assert.deepEqual(JSON.parse(config.data),{labor:'105.50',energy:'10',veterinary:'0',maintenance:'0',other:'0',farm});
  return {data:{labor:'105.50',energy:'10.00',veterinary:'0.00',maintenance:'0.00',other:'0.00'},status:200,statusText:'OK',headers:{},config};
 };
 const api=createAuthApi('https://example.test/api/v1/',create({adapter}));
 const costs=await api.saveDairyCosts(tokens,'pt-BR',farm,{labor:'105,50',energy:'10',veterinary:'0',maintenance:'0',other:'0'});
 assert.equal(costs.labor,'105.50');
});

test('outputs preserve report scope, escape names and keep spreadsheet formulas inert',()=>{
 const report=dairyReportSchema.parse({
  tab:'rebanho',header,tiles:{cows:1},count:1,page:1,next:false,
  by_batch:[],by_breed:[],results:[{...cow,name:'=HYPERLINK("<x>")',category:null}],
 });
 const document={title:'Relatório',scope:'Sítio · 30 dias',content:dairyReportContent(report,'pt-BR')};
 assert.match(dairyReportCsv(document),/Sítio · 30 dias/);
 assert.match(dairyReportCsv(document),/'=HYPERLINK\(""<x>""\)/);
 assert.doesNotMatch(dairyReportHtml(document),/<x>/);
 assert.match(dairyReportHtml(document),/&lt;x&gt;/);
});
