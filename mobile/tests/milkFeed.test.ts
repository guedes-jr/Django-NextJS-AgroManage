import test from 'node:test';
import assert from 'node:assert/strict';
import {completeFeeds,feedShortages,freeFeedSlots} from '../src/features/milk/milkFeedContracts';

const corn='11111111-1111-4111-8111-111111111111',silage='22222222-2222-4222-8222-222222222222';
const products=[{id:corn,name:'Milho',stock_kg:'0'},{id:silage,name:'Silagem',stock_kg:'100'}];

test('incomplete feed lines are not sent',()=>{
 assert.deepEqual(completeFeeds([{slot:'concentrate',item:corn,quantity_kg:'0'},{slot:'silage',item:'',quantity_kg:'3'}]),[]);
});
test('expired or missing stock is reported before sending',()=>{
 assert.deepEqual(feedShortages([{slot:'concentrate',item:corn,quantity_kg:'6.5'}],[],products),[{slot:'concentrate',item:corn,name:'Milho',available:0}]);
 assert.deepEqual(feedShortages([{slot:'silage',item:silage,quantity_kg:'30'}],[],products),[]);
});
test('stock already taken by this entry counts as available again',()=>{
 assert.deepEqual(feedShortages([{slot:'concentrate',item:corn,quantity_kg:'5'}],[{slot:'concentrate',item:corn,quantity_kg:'5'}],products),[]);
});
test('the same product in two types adds up',()=>{
 const feeds=[{slot:'silage' as const,item:silage,quantity_kg:'60'},{slot:'mineral' as const,item:silage,quantity_kg:'50'}];
 assert.equal(feedShortages(feeds,[],products).length,2);
 assert.deepEqual(freeFeedSlots(feeds),['concentrate']);
});
