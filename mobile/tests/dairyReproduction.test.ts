import assert from 'node:assert/strict';
import {test} from 'node:test';
import {addDays,dairySummarySchema,dryOffInputSchema,dairyVaccinationInputSchema,dairyProtocolStageInputSchema,ensureDairyRecord,dairyRecordSchema,saleInputSchema,cullInputSchema} from '../src/features/cattle/dairyReproductionContracts';
import {dairyReproductionMessages,fill} from '../src/features/cattle/dairyReproductionMessages';

const id='00000000-0000-4000-8000-000000000001',lot='00000000-0000-4000-8000-000000000002';
const index={value:'55.0',goal:'55',direction:'min',status:'met',sample:4};

test('stage outcomes associate cost with execution and notes with a changed date',()=>{
 const base={step:id,date:'2026-11-30',expected_date:'2026-11-30'};
 assert.equal(dairyProtocolStageInputSchema.safeParse({...base,outcome:'done',cost:'20.50'}).success,true);
 assert.equal(dairyProtocolStageInputSchema.safeParse({...base,outcome:'done',cost:'-1.00'}).success,false);
 assert.equal(dairyProtocolStageInputSchema.safeParse({...base,outcome:'rescheduled',notes:''}).success,false);
 const rescheduled={...base,date:'2026-12-01',outcome:'rescheduled',notes:'Equipe indisponível'};
 assert.equal(dairyProtocolStageInputSchema.safeParse(rescheduled).success,true);
 assert.equal(dairyProtocolStageInputSchema.safeParse({...rescheduled,cost:'20.50'}).success,false);
});

test('dry-off with medication needs lot and quantity together and a withdrawal not before the dry-off',()=>{
 const base={date:'2026-11-29',notes:'Secagem',inventory_lot:null,inventory_quantity:null,milk_withdrawal_until:null,meat_withdrawal_until:null};
 assert.equal(dryOffInputSchema.safeParse(base).success,true);
 assert.equal(dryOffInputSchema.safeParse({...base,inventory_lot:lot}).success,false);
 assert.equal(dryOffInputSchema.safeParse({...base,inventory_lot:lot,inventory_quantity:'4'}).success,true);
 assert.equal(dryOffInputSchema.safeParse({...base,inventory_lot:lot,inventory_quantity:'4',milk_withdrawal_until:'2026-11-28'}).success,false);
 assert.equal(dryOffInputSchema.safeParse({...base,notes:' '}).success,false);
 assert.equal(addDays('2026-11-29',30),'2026-12-29');
});

test('summary keeps server counts, alerts and the six goals',()=>{
 const summary=dairySummarySchema.parse({today:'2026-11-29',counts:{cows:3,lactating:2},pregnancy_rate:'14.3',
  alerts:[{kind:'dry_off',count:1,days_late:6}],upcoming:[{date:'2026-12-01',kind:'diagnosis',count:2}],
  indices:{period_start:'2025-11-29',period_end:'2026-11-29',first_service_conception:index,services_per_conception:{...index,direction:'max'},
   days_open:{...index,value:null,status:'no_data'},calving_interval:index,heat_detection:index,pregnancy_loss:index}});
 assert.equal(summary.alerts[0]?.days_late,6);
 assert.equal(summary.indices.days_open.status,'no_data');
 assert.throws(()=>dairySummarySchema.parse({...summary,alerts:[{kind:'invented',count:1,days_late:1}]}));
});

test('record is bound to the requested animal and every language names situations and steps',()=>{
 const record=dairyRecordSchema.parse({id,identifier:'L-1',name:'',farm:lot,farm_name:'Farm',batch_code:'',category:'Vaca',gender:'F',situation:'in_heat',
  next_step:{kind:'inseminate',date:'2026-11-29',overdue:false},lactation_number:2,dim:80,expected_birth_date:null,gestation_days:null,days_dry:null,
  breed_name:'',birth_date:null,age_days:null,days_on_farm:10,origin:'purchased',births:2,calves:1,dam_identifier:'',sire:'',notes:'',
  last_procedure:{title:'Cio',date:'2026-11-29'},actions:{primary:'mating',items:['mating','cancel_heat','sale','cull']},batch:null,
  reproduction:{last_mating_date:null,mating_type:null,sire_or_semen:'',expected_dry_off_date:null,losses:0,heats:1,protocols:0},
  weights:{current:null,last_date:null,gain:null},health:[]});
 assert.equal(ensureDairyRecord(record,id).actions.primary,'mating');
 assert.throws(()=>ensureDairyRecord(record,lot));
 for(const copy of Object.values(dairyReproductionMessages)){
  assert.ok(copy.situation.in_heat&&copy.step.inseminate&&copy.action.cancel_heat);
  assert.equal(fill(copy.late,{days:6}).includes('6'),true);
 }
});

test('individual sale needs buyer and a value, cull needs a known reason',()=>{
 const sale={date:'2026-11-29',buyer:'Frigorífico',amount:null,weight_kg:'500',price_per_kg:'9.50',due_date:null,notes:''};
 assert.equal(saleInputSchema.safeParse(sale).success,true);
 assert.equal(saleInputSchema.safeParse({...sale,weight_kg:null}).success,false);
 assert.equal(saleInputSchema.safeParse({...sale,weight_kg:null,price_per_kg:null,amount:'4750'}).success,true);
 assert.equal(saleInputSchema.safeParse({...sale,buyer:' '}).success,false);
 assert.equal(saleInputSchema.safeParse({...sale,due_date:'2026-11-28'}).success,false);
 assert.equal(cullInputSchema.safeParse({date:'2026-11-29',reason:'reproductive',notes:''}).success,true);
 assert.equal(cullInputSchema.safeParse({date:'2026-11-29',reason:'sold',notes:''}).success,false);
});

test('dairy vaccination accepts separate doses in one request and rejects duplicate or invalid rows',()=>{
 const a={vaccine_item:id,vaccine_name:'',dosage_ml:'2.50',dose_type:'reforco'};
 const b={vaccine_item:lot,vaccine_name:'',dosage_ml:'0.75',dose_type:'unica'};
 const input={request_key:id,application_date:'2026-11-30',notes:'',doses:[a,b]};
 assert.deepEqual(dairyVaccinationInputSchema.parse(input).doses.map(row=>row.dosage_ml),['2.50','0.75']);
 assert.equal(dairyVaccinationInputSchema.safeParse({...input,doses:[a,a]}).success,false);
 assert.equal(dairyVaccinationInputSchema.safeParse({...input,doses:[a,{...b,dosage_ml:'0'}]}).success,false);
 assert.equal(dairyVaccinationInputSchema.safeParse({...input,doses:[a,{...b,vaccine_item:null,vaccine_name:'Vacina externa',dosage_ml:null}]}).success,true);
});
