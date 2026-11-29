import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canCloseMilk,milkClosingSchema,monthSchema,previousMonth} from '../src/features/milk/closingContracts';
import {closingMessages} from '../src/features/milk/closingMessages';

const indicators={volume_liters:'100.00',produced_liters:'100.00',discarded_liters:'2.00',revenue:'225.00',feed_cost:'60.00',feed_cost_per_liter:'0.6000'};

test('milk closing contract, month and permission',()=>{
  const parsed=milkClosingSchema.parse({id:null,status:'not_started',status_display:'Não iniciado',version:0,competence:'2026-10',farm:{id:'00000000-0000-4000-8000-000000000001',name:'Fazenda'},
    indicators,computed:{volume_liters:'100.00',revenue:'225.00',feed_cost:'60.00'},pending:[{code:'collections_without_price',count:1,message:'1 coleta(s) sem preço.'}],rules:['Competência'],
    adjustments:[],history:[],missing_days:[],sources:{production:[{date:'2026-10-01',liters:'30.00',discarded:'2.00',sources:['individual']}],revenue:[],feed:[]}});
  assert.equal(parsed.indicators.feed_cost_per_liter,'0.6000');
  assert.equal(monthSchema.safeParse('2026-10').success,true);
  assert.equal(monthSchema.safeParse('2026-13').success,false);
  assert.equal(previousMonth(new Date(2026,0,15)),'2025-12');
  assert.equal(canCloseMilk('manager'),true);
  assert.equal(canCloseMilk('operator'),false);
});

test('closing texts exist in every language',()=>{
  const keys=Object.keys(closingMessages['pt-BR']).sort();
  for(const copy of Object.values(closingMessages))assert.deepEqual(Object.keys(copy).sort(),keys);
});
