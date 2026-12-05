import assert from 'node:assert/strict';
import test from 'node:test';
import { capitalizeFirst } from '../src/i18n/format';

test('capitalizeFirst only uppercases the first letter in every language', () => {
  assert.equal(capitalizeFirst('dezembro de 2026', 'pt-BR'), 'Dezembro de 2026');
  assert.equal(capitalizeFirst('4 de dezembro de 2026', 'pt-PT'), '4 de dezembro de 2026');
  assert.equal(capitalizeFirst('diciembre de 2026', 'es'), 'Diciembre de 2026');
  assert.equal(capitalizeFirst('December 2026', 'en'), 'December 2026');
  assert.equal(capitalizeFirst('', 'pt-BR'), '');
});
