import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AxiosError,create,type AxiosAdapter} from 'axios';
import {createAuthApi,AuthFailure,type AuthApi} from '../src/services/authApi';
import {SessionController} from '../src/features/auth/sessionController';
import {createMemoryLocalCache,snapshotKey} from '../src/features/offline/contracts';
import {MAX_BUNDLE_CHARS,PAGE_SIZE,buildBundle,bundleFor,inventoryBundleFor,pageFromBundle,stableStringify} from '../src/features/offline/farmDownload';
import {downloadMessages} from '../src/features/offline/downloadMessages';

const farm='5f8d0d55-2b7c-4c39-9a52-0d1d9f3f6a10';
const user={id:'u1',full_name:'Ana',email:'ana@example.com',force_password_change:false,is_platform_staff:false,affiliate_portal_only:false,
 access:{role:'admin',can_manage_users:true,can_view_financial:true,can_operate_crops:false,livestock_species:null,read_only:false,segments:['pecuaria-leiteira'],contracted_segments:['pecuaria-leiteira']}};

test('local copies do not depend on field order and bundles answer default filters only',()=>{
 assert.equal(stableStringify({b:1,a:{d:2,c:undefined}}),'{"a":{"d":2},"b":1}');
 assert.equal(snapshotKey('cattleList',[{page:1,kind:'animals'}]),snapshotKey('cattleList',[{kind:'animals',page:1}]));
 assert.deepEqual(bundleFor('cattleList',[{production:'dairy',kind:'animals',farm,search:'',status:'active',page:2}]),{farm,dataset:'herd:dairy:animals'});
 assert.equal(bundleFor('cattleList',[{production:'dairy',kind:'animals',farm,status:'sold',page:1}]),null);
 assert.equal(bundleFor('cattleList',[{production:'dairy',kind:'animals',status:'active',page:1}]),null);
 assert.deepEqual(bundleFor('cattleDetail',['animals','a1','dairy',farm]),{farm,dataset:'herd:dairy:animals',detail:'a1'});
 assert.deepEqual(inventoryBundleFor('inventoryPage',[{kind:'items',search:'x',status:'all',category:'',page:1}]),{dataset:'stock:items'});
 assert.equal(inventoryBundleFor('inventoryPage',[{kind:'items',status:'baixo',category:'',page:1}]),null);
 const rows=Array.from({length:45},(_,index)=>({id:`r${index}`,identifier:index===7?'Mimosa':`V-${index}`}));
 const bundle=buildBundle('herd:dairy:animals',farm,rows,{},false,1);
 const page3=pageFromBundle(bundle,{page:3});
 assert.equal(page3.results.length,45-2*PAGE_SIZE);
 assert.equal(page3.next,null);
 assert.equal(pageFromBundle(bundle,{page:1,search:'mimo'}).count,1);
 const big=buildBundle('herd:dairy:animals',farm,rows,{a:'x'.repeat(MAX_BUNDLE_CHARS)},false,1);
 assert.equal(big.truncated,true);
 assert.deepEqual(big.details,{});
});

test('download fills the bundles, answers offline and keeps the previous copy when an update fails',async()=>{
 let network=true;let failStock=false;
 const adapter:AxiosAdapter=async config=>{
  if(!network)throw new AxiosError('Network Error','ERR_NETWORK',config);
  const path=config.url!;
  const data=path==='auth/login/'?{access:'a',refresh:'r'}:path==='auth/me/'?user:path==='organizations/me/'?{id:'o1',name:'Org',language:'pt-BR'}:{results:[],next:null};
  return {config,data,status:200,statusText:'OK',headers:{}};
 };
 const base=createAuthApi('https://example.com/api/v1/',create({adapter}));
 const animals=[{id:'a1',identifier:'Mimosa'},{id:'a2',identifier:'Estrela'}];
 const api={...base,
  cattleList:async(_t:unknown,_l:unknown,query:{kind:string;page:number})=>({count:query.kind==='animals'?2:0,next:null,previous:null,results:query.kind==='animals'?animals:[]}),
  cattleDetail:async(_t:unknown,_l:unknown,_k:unknown,id:string)=>({id,identifier:id==='a1'?'Mimosa':'Estrela',detail:true}),
  inventorySummary:async()=>{if(failStock)throw new Error('timeout');return {items:3};},
  inventoryPage:async()=>({count:1,next:null,previous:null,results:[{id:'i1',nome:'Ração'}]}),
  inventoryDetail:async(_t:unknown,_l:unknown,_k:unknown,id:string)=>({id,nome:'Ração'}),
 } as unknown as AuthApi;
 const local=createMemoryLocalCache('ns');let stored:{access:string;refresh:string}|null=null;
 const controller=new SessionController(api,{read:async()=>stored,save:async t=>{stored=t;},clear:async()=>{stored=null;}},'pt-BR',local);
 await controller.signIn('ana@example.com','secret',true);
 assert.deepEqual(controller.farmDownloadDatasets(),['herd:dairy:animals','herd:dairy:batches','stock:summary','stock:items','stock:alerts']);
 const progress:number[]=[];
 const manifest=await controller.downloadFarm({id:farm,name:'Fazenda A'},done=>progress.push(done));
 assert.equal(progress.at(-1),5);
 assert.equal(manifest.datasets.find(item=>item.dataset==='herd:dairy:animals')?.count,2);
 assert.equal(manifest.datasets.some(item=>item.failed),false);
 failStock=true;
 const second=await controller.downloadFarm({id:farm,name:'Fazenda A'});
 const summary=second.datasets.find(item=>item.dataset==='stock:summary');
 assert.equal(summary?.failed,true);
 assert.equal(summary?.updatedAt,manifest.datasets.find(item=>item.dataset==='stock:summary')?.updatedAt);
 network=false;
 await controller.restore();
 assert.equal(controller.isOffline(),true);
 const page=await controller.cattleList({production:'dairy',kind:'animals',farm,search:'',status:'active',page:1});
 assert.equal(page.count,2);
 assert.equal((await controller.cattleDetail('animals','a2','dairy',farm) as {identifier:string}).identifier,'Estrela');
 assert.deepEqual(await controller.inventorySummary(),{items:3});
 await assert.rejects(controller.cattleList({production:'dairy',kind:'animals',farm,search:'',status:'sold',page:1}),(error:unknown)=>error instanceof AuthFailure&&error.key==='offline');
 await assert.rejects(controller.downloadFarm({id:farm,name:'Fazenda A'}),(error:unknown)=>error instanceof AuthFailure&&error.key==='offline');
 await controller.removeFarmDownload(farm);
 assert.equal(await controller.farmDownloadManifest(farm),null);
 await assert.rejects(controller.cattleDetail('animals','a2','dairy',farm));
});

test('download texts exist in every language',()=>{
 const keys=Object.keys(downloadMessages['pt-BR']).sort();
 for(const copy of Object.values(downloadMessages))assert.deepEqual(Object.keys(copy).sort(),keys);
});
