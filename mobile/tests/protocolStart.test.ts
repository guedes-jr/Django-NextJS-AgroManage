import assert from 'node:assert/strict';
import {test} from 'node:test';
import {create,AxiosError,type AxiosAdapter} from 'axios';
import {createAuthApi,ProtocolStartChanged,ProtocolStartUnconfirmed} from '../src/services/authApi';
import {SessionController} from '../src/features/auth/sessionController';
import {userSchema} from '../src/features/auth/contracts';
import {protocolStartInputSchema,protocolStartOptionsSchema,protocolStartReviewSchema,validateProtocolStart,type ProtocolStartInput} from '../src/features/cattle/protocolStartContracts';
import {protocolStartMessages} from '../src/features/cattle/protocolStartMessages';
const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,id=uuid(1),farm=uuid(2),animal=uuid(3),protocol=uuid(4),request_key=uuid(5),version='2026-11-09T08:00:00+00:00';
const user=userSchema.parse({id,full_name:'Manager',email:'test@example.com',force_password_change:false,is_platform_staff:false,affiliate_portal_only:false,access:{role:'manager',can_manage_users:false,can_view_financial:false,can_operate_crops:false,livestock_species:[],read_only:false}});
const input:ProtocolStartInput={farm,production:'dairy',animal,animal_version:version,protocol,protocol_version:1,assigned_to:id,start_date:'2026-11-09',request_key};
const record={id:animal,identifier:'C01',farm,purpose:'dairy',entry_date:'2026-01-01',version};
const review=()=>protocolStartReviewSchema.parse({farm:{id:farm,name:'Farm'},production:'dairy',animal:record,protocol:{id:protocol,name:'IATF',version:1},assigned_to:{id,full_name:'Manager'},start_date:'2026-11-09',steps:[{number:0,name:'Start',day:0,due_date:'2026-11-09'},{number:1,name:'Check',day:8,due_date:'2026-11-17'}],command:input,preview_token:'synthetic-review'});
async function fixture(){const calls:{path:string;body:unknown;params:Record<string,unknown>}[]=[];let mode='ok',actor=user,hold:(()=>Promise<void>)|undefined;const adapter:AxiosAdapter=async config=>{const path=config.url!,body=config.data?JSON.parse(config.data):undefined;calls.push({path,body,params:config.params});if(path==='auth/me/')await hold?.();let data:unknown=path==='auth/login/'?{access:'synthetic',refresh:'synthetic'}:path==='auth/me/'?actor:path==='organizations/me/'?{id:'org',name:'Org',language:'pt-BR'}:{};
 if(path.endsWith('/protocol-start-options/'))data={farm:{id:farm,name:'Farm'},production:'dairy',today:'2026-11-09',timezone:'America/Fortaleza',actor:{id,full_name:'Manager'}};
 if(path.endsWith('/protocol-start-animals/'))data={count:1,next:null,previous:null,results:[{...record,farm:mode==='foreign'?id:farm,purpose:mode==='segment'?'beef':'dairy'}]};
 if(path.endsWith('/protocol-start-preview/'))data=review();
 if(path.endsWith('/protocol-start-confirm/')){if(['400','409','408','503'].includes(mode))throw new AxiosError('synthetic',undefined,config,undefined,{config,data:{},status:Number(mode),statusText:'test',headers:{}});data=mode==='invalid'?{}:{id:uuid(6),farm,animal,protocol,start_date:'2026-11-09',steps:2,request_key};}
 return {config,data,status:200,statusText:'OK',headers:{}};};const controller=new SessionController(createAuthApi('https://example.com/api/v1/',create({adapter})),{read:async()=>null,save:async()=>{},clear:async()=>{}},'pt-BR');await controller.signIn('test@example.com','synthetic');return {controller,calls,mode:(v:string)=>{mode=v;},actor:(v:typeof user)=>{actor=v;},hold:(fn:()=>Promise<void>)=>{hold=fn;}};}
test('protocol start review validates relative dates order and required fields',()=>{assert.equal(review().steps[1]?.due_date,'2026-11-17');for(const steps of [[{...review().steps[0],due_date:'2026-11-10'}],[{...review().steps[0],number:1}],[]])assert.equal(protocolStartReviewSchema.safeParse({...review(),steps}).success,false);assert.equal(protocolStartInputSchema.safeParse({...input,request_key:'bad'}).success,false);});
test('protocol start review binds animal version template version assignee and idempotency key',()=>{validateProtocolStart(review(),input);for(const change of [{animal:id},{farm:id},{animal_version:'2026-11-09T09:00:00Z'},{protocol_version:2},{assigned_to:animal},{request_key:animal},{start_date:'2026-11-10'}])assert.throws(()=>validateProtocolStart(review(),{...input,...change}));});
test('protocol start catalog rejects foreign farm or segment and sends scoped page',async()=>{const f=await fixture();await f.controller.protocolStartOptions(farm,'dairy');await f.controller.protocolStartAnimals(farm,'dairy',2,'C01');assert.equal(f.calls.at(-1)?.params.page,2);for(const mode of ['foreign','segment']){f.mode(mode);await assert.rejects(f.controller.protocolStartAnimals(farm,'dairy',1,''));}});
test('protocol start consumes retained review once and sends only signed token',async()=>{const f=await fixture();await assert.rejects(f.controller.confirmProtocolStart(input,review()),ProtocolStartChanged);const held=await f.controller.previewProtocolStart(input);await f.controller.confirmProtocolStart(input,held);assert.deepEqual(f.calls.at(-1)?.body,{preview_token:'synthetic-review'});await assert.rejects(f.controller.confirmProtocolStart(input,held));});
test('protocol start modified review and different command cannot post',async()=>{const f=await fixture(),held=await f.controller.previewProtocolStart(input);await assert.rejects(f.controller.confirmProtocolStart({...input,request_key:animal},held));await assert.rejects(f.controller.confirmProtocolStart(input,{...held,farm:{...held.farm,name:'Changed'}}));assert.equal(f.calls.some(c=>c.path.endsWith('/protocol-start-confirm/')),false);});
test('protocol start known errors differ from uncertain receipt and timeout without replay',async()=>{const f=await fixture();for(const mode of ['400','409','408','503','invalid']){f.mode('ok');const held=await f.controller.previewProtocolStart(input);f.mode(mode);await assert.rejects(f.controller.confirmProtocolStart(input,held),error=>['400','409'].includes(mode)?!(error instanceof ProtocolStartUnconfirmed):error instanceof ProtocolStartUnconfirmed);await assert.rejects(f.controller.confirmProtocolStart(input,held));}assert.equal(f.calls.filter(c=>c.path.endsWith('/protocol-start-confirm/')).length,5);});
test('protocol start fresh operator scope readonly and session singleflight are enforced',async()=>{const f=await fixture();f.actor({...user,access:{...user.access,role:'operator',livestock_species:['bovinos'],read_only:true}});await assert.rejects(f.controller.previewProtocolStart(input));const g=await fixture();g.actor({...user,id:animal,access:{...user.access,role:'operator',livestock_species:['bovinos']}});await assert.rejects(g.controller.previewProtocolStart(input));const h=await fixture();let release!:()=>void;h.hold(()=>new Promise<void>(r=>{release=r;}));const pending=h.controller.previewProtocolStart(input);while(!release)await new Promise(r=>setTimeout(r,0));await assert.rejects(h.controller.previewProtocolStart(input));await h.controller.signOut();release();await assert.rejects(pending);assert.equal(h.calls.some(c=>c.path.endsWith('/protocol-start-preview/')),false);});
test('protocol start copy covers four organization languages',()=>{for(const locale of ['pt-BR','en','es','pt-PT'] as const)assert.deepEqual(Object.keys(protocolStartMessages[locale]).sort(),Object.keys(protocolStartMessages['pt-BR']).sort());});

test('dairy protocol review binds the selected cycle status',()=>{
 const chosen={...input,cycle_status:'not_cycling' as const};
 const reviewed=protocolStartReviewSchema.parse({...review(),cycle_status:chosen.cycle_status,command:chosen});
 validateProtocolStart(reviewed,chosen);
 assert.throws(()=>validateProtocolStart({...reviewed,cycle_status:'cycling'},chosen));
 assert.equal(protocolStartInputSchema.safeParse({...chosen,cycle_status:'unknown'}).success,false);
});

test('the guided protocol start accepts only the two built-in schedules and keeps their dates in review',()=>{
 const chosen=protocolStartInputSchema.parse({...input,protocol:undefined,protocol_version:undefined,management_days:11,cycle_status:'cycling'});
 const steps=[{number:0,name:'Iniciar',day:0,due_date:'2026-11-09'},{number:1,name:'Retirada',day:9,due_date:'2026-11-18'},{number:2,name:'Inseminação',day:11,due_date:'2026-11-20'}];
 const reviewed=protocolStartReviewSchema.parse({...review(),steps,cycle_status:'cycling',management_days:11,command:chosen});
 validateProtocolStart(reviewed,chosen);
 assert.throws(()=>validateProtocolStart({...reviewed,management_days:10},chosen));
 assert.equal(protocolStartInputSchema.safeParse({...chosen,management_days:12}).success,false);
 assert.equal(protocolStartInputSchema.safeParse({...chosen,protocol}).success,false);
 assert.equal(protocolStartOptionsSchema.safeParse({farm:{id:farm,name:'Farm'},production:'dairy',today:'2026-11-09',timezone:'UTC',actor:{id,full_name:'Manager'},standard_protocols:[{management_days:11,steps}]}).success,true);
});
