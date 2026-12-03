import assert from 'node:assert/strict';
import {test} from 'node:test';
import {create,type AxiosAdapter} from 'axios';
import {createAuthApi} from '../src/services/authApi';
import {SessionController} from '../src/features/auth/sessionController';
import {userSchema} from '../src/features/auth/contracts';
import {tankQuerySchema,tankSchema,tankPageSchema,ensureTankScope} from '../src/features/milk/tankContracts';
import {tankMessages} from '../src/features/milk/tankMessages';
const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,id=uuid(1),farm=uuid(2),tank=()=>({id,farm,farm_name:'Farm',name:'Tank',capacity_liters:'1000.00',balance_liters:'10.25',is_active:true,notes:''});
const user=userSchema.parse({id,full_name:'Operator',email:'test@example.com',force_password_change:false,is_platform_staff:false,affiliate_portal_only:false,access:{role:'operator',can_manage_users:false,can_view_financial:false,can_operate_crops:false,livestock_species:['bovinos'],read_only:true}});
async function fixture(actor=user){const calls:{path:string;method:string;params:Record<string,unknown>}[]=[];let mode='ok';const adapter:AxiosAdapter=async config=>{const path=config.url!;calls.push({path,method:config.method!,params:config.params});const item={...tank(),...(mode==='foreign'?{farm:uuid(3)}:{}),...(mode==='wrongId'?{id:uuid(3)}:{}),...(mode==='inactive'?{is_active:false}:{})};const data=path==='auth/login/'?{access:'synthetic',refresh:'synthetic'}:path==='auth/me/'?actor:path==='organizations/me/'?{id:'org',name:'Org',language:'pt-BR'}:path.endsWith('/milk-tanks/')?{count:1,next:'https://outside.invalid/next',previous:null,results:[item]}:item;return {config,data,status:200,statusText:'OK',headers:{}};};const controller=new SessionController(createAuthApi('https://example.com/api/v1/',create({adapter})),{read:async()=>null,save:async()=>{},clear:async()=>{}},'pt-BR');await controller.signIn('test@example.com','synthetic');return {controller,calls,mode:(v:string)=>{mode=v;}};}
test('tank schemas preserve exact volumes and reject malformed scope/pagination',()=>{assert.equal(tankSchema.parse(tank()).balance_liters,'10.25');for(const value of ['0.00','-1.00','1e3','NaN'])assert.equal(tankSchema.safeParse({...tank(),capacity_liters:value}).success,false);assert.equal(tankQuerySchema.safeParse({farm:'invalid',page:1,status:'active'}).success,false);assert.equal(tankQuerySchema.safeParse({page:0,status:'active'}).success,false);assert.equal(tankPageSchema.safeParse({count:2,next:null,previous:null,results:[tank(),tank()]}).success,false);});
test('tank scope binds both requested identity and farm',()=>{ensureTankScope(tank(),farm,id);assert.throws(()=>ensureTankScope(tank(),uuid(3),id));assert.throws(()=>ensureTankScope(tank(),farm,uuid(3)));});
test('tank GET services keep filters and local pagination URLs, without financial requests',async()=>{const f=await fixture();await f.controller.milkTanks({farm,page:2,status:'active'});assert.deepEqual(f.calls.at(-1)?.params,{farm,page:2,page_size:20,is_active:true});await f.controller.milkTanks({page:1,status:'all'});assert.equal(f.calls.at(-1)?.params.is_active,undefined);await f.controller.milkTank(id,farm);assert.ok(f.calls.filter(c=>c.path.includes('milk-tanks')).every(c=>c.method==='get'));assert.equal(f.calls.some(c=>c.path.includes('outside.invalid')||c.path.includes('movements')),false);});
test('tank foreign farm wrong identity and mismatched status never reach UI',async()=>{const f=await fixture();f.mode('foreign');await assert.rejects(f.controller.milkTanks({farm,page:1,status:'all'}));await assert.rejects(f.controller.milkTank(id,farm));f.mode('wrongId');await assert.rejects(f.controller.milkTank(id,farm));f.mode('inactive');await assert.rejects(f.controller.milkTanks({farm,page:1,status:'active'}));await f.controller.milkTanks({farm,page:1,status:'inactive'});});
test('tank readonly bovine operator allowed; feeder unscoped operator and logout blocked before transport',async()=>{const f=await fixture();await f.controller.milkTank(id,farm);await f.controller.signOut();const count=f.calls.length;await assert.rejects(f.controller.milkTank(id,farm));assert.equal(f.calls.length,count);for(const access of [{...user.access,role:'veterinarian' as const},{...user.access,livestock_species:[]}]){const denied=await fixture({...user,access});const before=denied.calls.length;await assert.rejects(denied.controller.milkTanks({page:1,status:'all'}));assert.equal(denied.calls.length,before);}});
test('tank messages cover all organization locales',()=>{for(const locale of ['pt-BR','en','es','pt-PT'] as const)assert.deepEqual(Object.keys(tankMessages[locale]).sort(),Object.keys(tankMessages['pt-BR']).sort());});

test('capacity alerts include an exactly full tank and reject an inconsistent response',async()=>{
 let balance='1000.00';
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.params.at_capacity,true);
  return {config,data:{count:1,next:null,previous:null,results:[{...tank(),balance_liters:balance}]},status:200,statusText:'OK',headers:{}};
 };
 const api=createAuthApi('https://example.invalid/api/v1/',create({adapter}));
 const token={access:'test',refresh:'test'},query={status:'active' as const,page:1,atCapacity:true as const};
 assert.equal((await api.milkTanks(token,'pt-BR',query)).count,1);
 balance='999.99';
 await assert.rejects(api.milkTanks(token,'pt-BR',query),/tank capacity/);
});

test('antibiotic alerts only accept one positive test per tank',async()=>{
 const row={id,farm,tank:id,tank_name:'Tank',farm_name:'Farm',date:'2026-11-13',sample:'A',temperature_c:null,fat_percent:null,protein_percent:null,scc:null,tbc:null,antibiotics:'positive',notes:'',recorded_by:'Operator'};
 let results=[row];
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,'livestock/cattle/milk-tank-quality/');
  assert.deepEqual(config.params,{view:'mobile',antibiotic_alerts:true,page_size:5});
  return {config,data:{count:results.length,next:null,previous:null,results},status:200,statusText:'OK',headers:{}};
 };
 const api=createAuthApi('https://example.invalid/api/v1/',create({adapter}));
 const token={access:'test',refresh:'test'};
 assert.deepEqual((await api.milkTankAntibioticAlerts(token,'pt-BR')).results,[row]);
 results=[row,{...row,id:uuid(3)}];
 await assert.rejects(api.milkTankAntibioticAlerts(token,'pt-BR'),/tank antibiotic alerts/);
 results=[{...row,antibiotics:'negative'}];
 await assert.rejects(api.milkTankAntibioticAlerts(token,'pt-BR'),/tank antibiotic alerts/);
});
