import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checklistSchema,stepQuickAction} from '../src/features/onboarding/gettingStartedContracts';
import {gettingStartedMessages} from '../src/features/onboarding/messages';

test('checklist contract and native destinations follow the quick actions catalog',()=>{
 const data=checklistSchema.parse({visible:true,state:'active',segments:[{code:'pecuaria-leiteira',completed:false,steps:[
  {code:'farm',done:true,allowed:true,farm:{id:'00000000-0000-4000-8000-000000000001',name:'Sítio'}},{code:'dairy_animals',done:false,allowed:true},{code:'first_milk',done:false,allowed:false}]}]});
 assert.equal(data.segments[0]?.steps.length,3);
 assert.deepEqual(stepQuickAction,{farm:null,dairy_animals:'dairyAnimal',first_milk:'milk'});
 assert.equal(checklistSchema.safeParse({visible:true,state:'active',segments:[{code:'x',completed:false,steps:[{code:'unknown',done:false,allowed:true}]}]}).success,false);
});

test('checklist texts exist in every language',()=>{
 for(const copy of Object.values(gettingStartedMessages)){assert.ok(copy.title&&copy.postpone&&copy.resume);assert.deepEqual(Object.keys(copy.steps).sort(),['dairy_animals','farm','first_milk']);}
});
