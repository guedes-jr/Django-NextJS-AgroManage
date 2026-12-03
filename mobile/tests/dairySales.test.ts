import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dairySaleCommandSchema,dairySalesMessages,fill,parseSaleAmount} from '../src/features/cattle/dairySales';

test('sale value accepts Brazilian and plain formats', () => {
  assert.equal(parseSaleAmount('3.500,00'), '3500.00');
  assert.equal(parseSaleAmount('3500,5'), '3500.50');
  assert.equal(parseSaleAmount('3500.50'), '3500.50');
  assert.equal(parseSaleAmount('R$ 1.234.567'), '1234567.00');
  assert.equal(parseSaleAmount('0'), '');
  assert.equal(parseSaleAmount(''), '');
});

test('sale command needs animals, value and the text of an "other" reason', () => {
  const base = {animals: ['7f1c7bc2-6a35-4f8f-9a8e-1f0e6c2d5b11'], date: '2026-12-03', buyer: '', reason: 'normal' as const, reason_other: '', amount: '100.00', notes: '', request_key: '0b8c4b8e-2f7a-4d55-9c43-8a4f1d9e3c22'};
  assert.equal(dairySaleCommandSchema.safeParse(base).success, true);
  assert.equal(dairySaleCommandSchema.safeParse({...base, animals: []}).success, false);
  assert.equal(dairySaleCommandSchema.safeParse({...base, reason: 'other'}).success, false);
  assert.equal(dairySaleCommandSchema.safeParse({...base, reason: 'other', reason_other: 'Mudança de raça'}).success, true);
});

test('sales copy exists in the four languages with the eight reasons', () => {
  for (const copy of Object.values(dairySalesMessages)) {
    assert.equal(Object.keys(copy.reasons).length, 8);
    assert.match(fill(copy.amountAverage, {total: 'A', average: 'B'}), /A.*B/);
  }
});
