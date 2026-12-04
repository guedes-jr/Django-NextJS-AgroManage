import assert from 'node:assert/strict';
import {test} from 'node:test';
import {create,type AxiosAdapter} from 'axios';
import {createAuthApi} from '../src/services/authApi';
import {couponSchema,enabledPaymentMethods,organizationSchema,priceDiscounts,safePaymentUrl} from '../src/features/organization/contracts';
import {isCardRegistrationFieldValid,previewCardBrand,type CardRegistration} from '../src/features/billing/savedCardContracts';
import {organizationMessages} from '../src/features/organization/messages';

const price={currency:'BRL',gross:'150.00',subtotal:'140.00',discount_total:'24.00',total:'126.00',
 lines:[{segment_code:'plantacoes',name:'Plantações',tier_label:'Até 1 hectare',base:'100.00',on_request:false,total:'90.00',discounts:[{id:'d1',description:'Seg',kind:'percentage',source:'manual',amount:'10.00'}]},
  {segment_code:'gado-de-corte',name:'Gado de corte',tier_label:'Sob consulta',base:'0.00',on_request:true,total:'0.00',discounts:[]}],
 subscription_discounts:[{id:'d2',description:'Parceria',kind:'percentage',source:'manual',amount:'14.00'}]};

test('organization payload carries the itemized price',()=>{
 const org=organizationSchema.parse({id:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',name:'Org',language:'pt-BR',subscription:{status:'active',billing_cycle:'monthly',items:[],price}});
 assert.equal(org.subscription?.price?.total,'126.00');
 assert.equal(org.subscription?.price?.lines[1]?.on_request,true);
 assert.deepEqual(priceDiscounts(org.subscription!.price!,'Assinatura').map(row=>[row.scope,row.amount]),[['Plantações','10.00'],['Assinatura','14.00']]);
});

test('coupon codes follow the platform rule',()=>{
 for(const code of ['BEMVINDO','promo-10','A_1'])assert.equal(couponSchema.safeParse(code).success,true,code);
 for(const code of ['x','com espaço','a'.repeat(41),'ação'])assert.equal(couponSchema.safeParse(code).success,false,code);
});

test('redeeming sends the upper-case code and validates the new price',async()=>{
 let body:unknown;
 const adapter:AxiosAdapter=async config=>{body=JSON.parse(config.data);assert.equal(config.url,'organizations/me/subscription/coupon/');return {config,data:price,status:201,statusText:'Created',headers:{}};};
 const api=createAuthApi('https://example.com/api/v1/',create({adapter}));
 const result=await api.redeemCoupon({access:'a',refresh:'r'},'pt-BR',' bemvindo ');
 assert.deepEqual(body,{code:'BEMVINDO'});assert.equal(result.total,'126.00');
});

test('subscription texts exist in the four languages',()=>{
 for(const copy of Object.values(organizationMessages))for(const key of ['total','discounts','coupon','couponApply','couponInvalid','yearly','nextMonthly','nextAnnual','showSegments','hideSegments','cycleTotal'] as const)assert.ok(copy[key]?.trim(),key);
});

test('subscription payment settings respect enabled methods and preserve the preference',()=>{
 const org=organizationSchema.parse({id:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',name:'Org',language:'pt-BR',subscription:{
  status:'active',preferred_payment_method:'credit_card',payment_methods:['credit_card','pix','unknown'],
 }});
 assert.equal(org.subscription?.preferred_payment_method,'credit_card');
 assert.deepEqual(enabledPaymentMethods(org.subscription),['pix','credit_card']);
 assert.deepEqual(enabledPaymentMethods({payment_methods:['boleto']}),['boleto']);
 assert.deepEqual(enabledPaymentMethods({payment_methods:[]}),[]);
});

test('invoice actions request Pix, boleto, or the hosted card page for the selected invoice',async()=>{
 const id='6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
 const responses={
  pix:{pix_copy_paste:'000201',pix_qr_image:'base64',expires_at:'2026-12-04T20:00:00Z'},
  boleto:{digitable_line:'123456',bank_slip_url:'https://example.com/boleto'},
  credit_card:{payment_url:'https://example.com/invoice'},
 };
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,`organizations/me/invoices/${id}/payment/`);
  const method=config.params.method as keyof typeof responses;
  assert.ok(responses[method]);
  return {config,data:{method,amount:'126.00',number:'FM-2027-001',...responses[method]},status:200,statusText:'OK',headers:{}};
 };
 const api=createAuthApi('https://example.com/api/v1/',create({adapter}));
 const tokens={access:'a',refresh:'r'};
 const pix=await api.invoicePayment(tokens,'pt-BR',id,'pix');
 assert.equal(pix.pix_copy_paste,'000201');
 assert.equal(pix.number,'FM-2027-001');
 assert.equal(pix.amount,'126.00');
 assert.equal((await api.invoicePayment(tokens,'pt-BR',id,'boleto')).digitable_line,'123456');
 assert.equal(safePaymentUrl((await api.invoicePayment(tokens,'pt-BR',id,'credit_card')).payment_url),'https://example.com/invoice');
 assert.equal(safePaymentUrl('http://example.com/invoice'),null);
});

test('card registration validates each field independently',()=>{
 const card:CardRegistration={
  number:'4242424242424242',name:'Titular',expiry_month:'12',expiry_year:'2030',
  cvv:'123',document:'12345678901',email:'holder@example.invalid',postal_code:'60000000',
  address_number:'10',phone:'85900000000',
 };
 assert.equal(isCardRegistrationFieldValid('number',{...card,cvv:'',email:''}),true);
 assert.equal(isCardRegistrationFieldValid('expiry_month',{...card,expiry_month:'13'}),false);
 assert.equal(isCardRegistrationFieldValid('cvv',{...card,cvv:'12'}),false);
 assert.equal(isCardRegistrationFieldValid('postal_code',{...card,postal_code:''}),false);
 for(const field of Object.keys(card) as (keyof CardRegistration)[]){
  assert.equal(isCardRegistrationFieldValid(field,card),true);
 }
});

test('card preview detects recognized prefixes without treating partial prefixes as Mastercard',()=>{
 assert.equal(previewCardBrand('').name,'');
 assert.equal(previewCardBrand('222').name,'');
 assert.equal(previewCardBrand('4').name,'Visa');
 assert.equal(previewCardBrand('51').name,'Mastercard');
 assert.equal(previewCardBrand('2221').name,'Mastercard');
 assert.equal(previewCardBrand('2721').name,'');
 assert.equal(previewCardBrand('37').name,'American Express');
});

test('saved card endpoints expose only masked metadata and submit the selected card id',async()=>{
 const invoice='6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
 const cardId='123e4567-e89b-42d3-a456-426614174000';
 const card={id:cardId,last_four:'4242',brand:'VISA',is_default:true,last_used_at:null};
 const adapter:AxiosAdapter=async config=>{
  if(config.method==='get'){
   assert.equal(config.url,'organizations/me/subscription/cards/');
   return {config,data:{available:true,cards:[{...card,creditCardToken:'never-expose'}]},status:200,statusText:'OK',headers:{}};
  }
  assert.equal(config.url,`organizations/me/invoices/${invoice}/saved-card/`);
  assert.deepEqual(JSON.parse(config.data),{card_id:cardId,expected_amount:"80.00"});
  return {config,data:{status:'pending'},status:202,statusText:'Accepted',headers:{}};
 };
 const api=createAuthApi('https://example.com/api/v1/',create({adapter}));
 const tokens={access:'a',refresh:'r'};
 assert.deepEqual(await api.savedCards(tokens,'pt-BR'),{available:true,cards:[card]});
 assert.deepEqual(await api.payWithSavedCard(tokens,'pt-BR',invoice,cardId,'80.00'),{status:'pending'});
});

test('confirming a subscription leaves the payment method to the invoice',async()=>{
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,'organizations/me/subscription/subscribe/');
  assert.deepEqual(JSON.parse(config.data),{});
  return {config,data:{invoice:null},status:200,statusText:'OK',headers:{}};
 };
 const api=createAuthApi('https://example.com/api/v1/',create({adapter}));
 assert.deepEqual(await api.confirmSubscription({access:'a'},'pt-BR'),{invoice:null});
});

test('editing the organization profile preserves the document field in the update',async()=>{
 const adapter:AxiosAdapter=async config=>{
  assert.equal(config.url,'organizations/me/');
  assert.equal(config.method,'patch');
  assert.deepEqual(JSON.parse(config.data),{name:'Fazenda Exemplo',email:'contato@example.test',phone:'85999999999',document:'12.345.678/0001-90'});
  return {config,data:{id:'6a4b3d2c-1e0f-4a9b-8c7d-6e5f4a3b2c1d',name:'Fazenda Exemplo',language:'pt-BR',document:'12.345.678/0001-90'},status:200,statusText:'OK',headers:{}};
 };
 const api=createAuthApi('https://example.com/api/v1/',create({adapter}));
 const result=await api.updateOrganization({access:'a',refresh:'r'},'pt-BR',{
  name:'Fazenda Exemplo',email:'contato@example.test',phone:'85999999999',document:'12.345.678/0001-90',
 });
 assert.equal(result.document,'12.345.678/0001-90');
});
