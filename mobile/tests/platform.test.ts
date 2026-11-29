import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actionLabel,canAnswerTickets,canManagePlatform,canReadAudit,canReadHealth,canRecordPayment,financeSummarySchema,nextStatuses,paymentInputSchema,platformDashboardSchema,platformOrganizationSchema,platformSubscriptionPageSchema,platformUserDraft,platformUserPayload,platformUserSchema,teamReplySchema} from '../src/features/platform/contracts';
import {platformMessages} from '../src/features/platform/messages';
import axios from 'axios';
import {createPlatformEndpoints} from '../src/services/platformApi';

const staff=(role:string)=>({id:'s',email:'s@example.com',full_name:'S',role,role_display:'',mfa_required:false});

test('only owner and administrator change customer data in the app',()=>{
 assert.equal(canManagePlatform(staff('platform_owner')),true);
 assert.equal(canManagePlatform(staff('platform_admin')),true);
 for(const role of ['platform_support','platform_auditor','platform_developer'])assert.equal(canManagePlatform(staff(role)),false,role);
});

test('user payload keeps segments only for scoped roles and omits a locked role',()=>{
 const user=platformUserSchema.parse({id:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',email:'Vet@Example.com',full_name:'Vet',role:'veterinarian',is_active:true,segments:['area-veterinario','suinocultura'],contracted_segments:['suinocultura','area-veterinario']});
 const draft=platformUserDraft(user);
 assert.deepEqual(draft.segments,['suinocultura']);
 assert.deepEqual(platformUserPayload(draft,{roleLocked:false}),{full_name:'Vet',email:'vet@example.com',phone:'',role:'veterinarian',segments:['suinocultura'],operator_read_only:false});
 const manager=platformUserPayload({...draft,role:'manager',segments:[]},{roleLocked:true});
 assert.equal('role' in manager,false);assert.equal('segments' in manager,false);
});

test('API payloads parse with optional blocks missing',()=>{
 assert.equal(platformOrganizationSchema.parse({id:'o',name:'Org',status:'suspended'}).users_count,0);
 const dashboard=platformDashboardSchema.parse({organizations:{total:3},users:{total:5},finance:{mrr:'10.5'}});
 assert.equal(dashboard.finance.mrr,'10.5');assert.equal(dashboard.support,undefined);
});

test('subscription preserves segment pricing and quote state',()=>{
 const result=platformSubscriptionPageSchema.parse({count:1,next:null,previous:null,results:[{id:'s',organization:'o',organization_name:'Org',status:'active',status_display:'Ativa',billing_cycle_display:'Mensal',price:{currency:'BRL',total:'10.00',lines:[{segment_code:'suinocultura',name:'Suínos',tier_label:'Faixa 1',on_request:true}]}}]});
 assert.equal(result.results[0]?.price.lines[0]?.on_request,true);
 assert.equal(result.results[0]?.price.total,'10.00');
});

test('coupon search sends pagination and server filters',async()=>{
 let params:unknown;
 const http=axios.create({adapter:async config=>{params=config.params;return {data:{count:0,next:null,previous:null,results:[]},status:200,statusText:'OK',headers:{},config};}});
 const api=createPlatformEndpoints(http,()=>({headers:{}}));
 await api.platformCoupons({access:'token'},'pt-BR',undefined,{page:2,search:'VERAO',status:'false',kind:'percentage'});
 assert.deepEqual(params,{page_size:25,page:2,search:'VERAO',is_active:'false',kind:'percentage'});
});

test('finance charts preserve aggregates and send the selected scope',async()=>{
 let params:unknown;
 const http=axios.create({adapter:async config=>{params=config.params;return {data:{receipts:[{month:'2026-01-01T00:00:00Z',amount:'12.50'}],distribution:[{status:'open',count:2,total:'90.00'}]},status:200,statusText:'OK',headers:{},config};}});
 const api=createPlatformEndpoints(http,()=>({headers:{}}));
 const result=await api.platformFinance({access:'token'},'pt-BR',undefined,{status:'open',search:'Org',date_from:'2026-01-01',date_to:'2026-01-31'});
 assert.deepEqual(params,{status:'open',search:'Org',date_from:'2026-01-01',date_to:'2026-01-31'});
 assert.equal(result.receipts[0]?.amount,'12.50');assert.equal(result.distribution[0]?.count,2);assert.equal(result.distribution[0]?.total,'90.00');
});

test('settings loads every page and disables the requested maintenance only',async()=>{
 const calls:{url:string;method:string;data:unknown}[]=[];
 const id='6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
 const http=axios.create({adapter:async config=>{calls.push({url:config.url??'',method:config.method??'',data:config.data});const second=config.params?.page===2;const flag={id,key:'feature',name:'Feature',description:'',is_enabled:false,rollout_percentage:100};return {data:config.method==='patch'?{}:{count:2,next:config.url?.includes('feature-flags')&&!second?'next':null,previous:null,results:config.url?.includes('feature-flags')?[flag]:[]},status:200,statusText:'OK',headers:{},config};}});
 const api=createPlatformEndpoints(http,()=>({headers:{}}));
 const result=await api.platformSettings({access:'token'},'pt-BR');
 assert.equal(result.flags.length,2);
 await api.savePlatformSetting({access:'token'},'pt-BR','maintenance',{is_active:false},id);
 assert.ok(calls.some(call=>call.url===`platform/maintenance/${id}/`&&call.method==='patch'&&JSON.parse(String(call.data)).is_active===false));
});

test('backoffice texts exist in the four languages',()=>{
 for(const copy of Object.values(platformMessages))for(const key of ['title','organizations','users','suspend','resetPassword','confirmBlock','webHint'] as const)assert.ok(copy[key]?.trim(),key);
});


test('ticket, finance, audit and health follow the platform roles',()=>{
 assert.equal(canAnswerTickets(staff('platform_support')),true);assert.equal(canAnswerTickets(staff('platform_auditor')),false);
 assert.equal(canRecordPayment(staff('platform_admin')),true);assert.equal(canRecordPayment(staff('platform_support')),false);
 assert.equal(canReadAudit(staff('platform_auditor')),true);assert.equal(canReadAudit(staff('platform_developer')),false);
 assert.equal(canReadHealth(staff('platform_developer')),true);assert.equal(canReadHealth(staff('platform_support')),false);
});

test('ticket transitions and team replies',()=>{
 assert.deepEqual(nextStatuses('open'),['in_progress','waiting_customer','resolved']);
 assert.deepEqual(nextStatuses('resolved'),['open','closed']);
 assert.deepEqual(nextStatuses('closed'),['open']);
 assert.equal(teamReplySchema.safeParse({body:'  ',request_key:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',expected_version:1,is_internal:false}).success,false);
 assert.equal(teamReplySchema.parse({body:' Olá ',request_key:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',expected_version:2,is_internal:true}).body,'Olá');
});

test('payment amount accepts comma decimals and rejects zero',()=>{
 assert.equal(paymentInputSchema.parse({amount:'79,90',payment_method:'pix',notes:''}).amount,'79.90');
 for(const amount of ['0','0,00','-1','abc','1.234'])assert.equal(paymentInputSchema.safeParse({amount,payment_method:'pix',notes:''}).success,false,amount);
 assert.equal(financeSummarySchema.parse({mrr:12.5}).mrr,'12.5');
});

test('audit codes become readable labels and new texts exist in four languages',()=>{
 assert.equal(actionLabel('organization.deleted'),'Organization deleted');
 assert.equal(actionLabel('subscription.segment_added'),'Subscription segment added');
 for(const copy of Object.values(platformMessages))for(const key of ['tickets','assignMe','internal','finance','recordPayment','catalog','audit','health'] as const)assert.ok(copy[key]?.trim(),key);
});
