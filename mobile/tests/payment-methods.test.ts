import assert from 'node:assert/strict';
import {test} from 'node:test';
import {enabledPaymentMethods} from '../src/features/organization/contracts';

test('only methods enabled in the organization gateway are offered',()=>{
  assert.deepEqual(enabledPaymentMethods({payment_methods:['credit_card','pix']}),['pix','credit_card']);
  assert.deepEqual(enabledPaymentMethods({payment_methods:[]}),[]);
  assert.deepEqual(enabledPaymentMethods({payment_methods:['any','debit_card']}),[]);
  assert.deepEqual(enabledPaymentMethods(null),['pix','boleto','credit_card']);
});
