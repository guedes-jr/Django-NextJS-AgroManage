import assert from 'node:assert/strict';
import {test} from 'node:test';
import {improvementSchema,improvementTone} from '../src/features/docs/contracts';
import {docsMessages} from '../src/features/docs/messages';

test('improvement protocols parse and map status tones',()=>{
 const row=improvementSchema.parse({id:'3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c',protocol:'MEL-2026-00001',title:'Filtro',status:'development',status_note:'Aprovado',created_at:'2026-11-29T10:00:00Z',links:[]});
 assert.equal(improvementTone(row.status),'info');
 assert.equal(improvementTone('done'),'success');
 assert.throws(()=>improvementSchema.parse({...row,status:'other'}));
});

test('docs messages exist in the four languages',()=>{
 const keys=Object.keys(docsMessages['pt-BR']).sort();
 for(const language of ['en','es','pt-PT'] as const)assert.deepEqual(Object.keys(docsMessages[language]).sort(),keys);
});
