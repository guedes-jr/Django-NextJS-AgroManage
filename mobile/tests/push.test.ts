import assert from 'node:assert/strict';
import {test} from 'node:test';
import {create,type AxiosAdapter} from 'axios';
import {createAuthApi} from '../src/services/authApi';
import {SessionController} from '../src/features/auth/sessionController';
import {userSchema} from '../src/features/auth/contracts';
import {pushDataSchema,pushDeviceSchema,pushTokenSchema} from '../src/features/notifications/pushContracts';
import {pushMessages} from '../src/features/notifications/messages';
const id='00000000-0000-4000-8000-000000000001';
const user=userSchema.parse({id,full_name:'Gestor',email:'test@example.com',force_password_change:false,is_platform_staff:false,affiliate_portal_only:false,access:{role:'manager',can_manage_users:true,can_view_financial:true,can_operate_crops:false,livestock_species:[],read_only:false}});
const device={id,platform:'android',app_version:'1.0.0',permission:'granted',is_active:true,last_seen_at:'2026-11-28T12:00:00Z',last_push_at:null};
const token='ExponentPushToken[abc]';

async function fixture(){
  const calls:{path:string;method:string;body:unknown}[]=[];
  const adapter:AxiosAdapter=async config=>{
    const path=config.url!,body=config.data?JSON.parse(config.data):undefined;calls.push({path,method:config.method!,body});
    const data=path==='auth/login/'?{access:'synthetic',refresh:'synthetic'}:path==='auth/me/'?user:path==='organizations/me/'?{id:'org',name:'Org',language:'pt-BR'}:path==='notifications/push-devices/'?device:{};
    return {config,data,status:200,statusText:'OK',headers:{}};
  };
  const controller=new SessionController(createAuthApi('https://example.com/api/v1/',create({adapter})),{read:async()=>null,save:async()=>{},clear:async()=>{}},'pt-BR');
  await controller.signIn('test@example.com','synthetic');
  return {controller,calls};
}

test('push contracts accept only Expo tokens and known payloads',()=>{
  assert.equal(pushTokenSchema.safeParse(token).success,true);
  assert.equal(pushTokenSchema.safeParse('ExpoPushToken[x]').success,true);
  assert.equal(pushTokenSchema.safeParse('fcm-token').success,false);
  assert.equal(pushDataSchema.safeParse({notification_id:id,link:'/home/agenda'}).success,true);
  assert.equal(pushDataSchema.safeParse({notification_id:'1'}).success,false);
  assert.equal(pushDeviceSchema.parse(device).permission,'granted');
});

test('device is registered for the session and removed on sign-out before the session is revoked',async()=>{
  const {controller,calls}=await fixture();
  await controller.registerPushDevice({token,platform:'android',app_version:'1.0.0',language:'pt-BR',permission:'granted'});
  const registered=calls.find(call=>call.path==='notifications/push-devices/'&&call.method==='post');
  assert.deepEqual(registered?.body,{token,platform:'android',app_version:'1.0.0',language:'pt-BR',permission:'granted'});
  await controller.signOut();
  await new Promise(resolve=>setTimeout(resolve,10));
  const removal=calls.findIndex(call=>call.path==='notifications/push-devices/'&&call.method==='delete');
  const logout=calls.findIndex(call=>call.path==='auth/logout/');
  assert.ok(removal>=0);
  assert.deepEqual(calls[removal]?.body,{token});
  if(logout>=0)assert.ok(removal<logout);
});

test('push texts cover all languages and Android channels',()=>{
  for(const copy of Object.values(pushMessages)){
    assert.deepEqual(Object.keys(copy.channels).sort(),['agenda','animals','finance','general','stock']);
    assert.ok(copy.enable&&copy.denied&&copy.unconfigured);
  }
});

test('device list is parsed and a device is removed by id',async()=>{
  const {pushDevicesSchema}=await import('../src/features/notifications/pushContracts');
  const parsed=pushDevicesSchema.parse({devices:[{id,platform:'ios',app_version:'1.0.0',last_seen_at:'2026-11-28T12:00:00Z',last_push_at:null}],browsers:[{id,user_agent:'Firefox',last_seen_at:'2026-11-28T12:00:00Z'}]});
  assert.equal(parsed.devices[0]?.platform,'ios');
  const {controller,calls}=await fixture();
  await controller.removePushDeviceById(id);
  assert.ok(calls.some(call=>call.path===`notifications/push-devices/${id}/`&&call.method==='delete'));
});
