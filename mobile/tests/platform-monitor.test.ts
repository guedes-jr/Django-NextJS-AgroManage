import assert from 'node:assert/strict';
import {test} from 'node:test';
import {backupListSchema,integrationListSchema,operationTone} from '../src/features/platform/monitorContracts';
import {monitorMessages} from '../src/features/platform/monitorMessages';

test('platform monitor contracts accept panel payloads and map delivery tones',()=>{
 const rows=integrationListSchema.parse([{id:'3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c',purpose:'messaging',purpose_display:'Mensageria',provider_name:'Telegram',display_name:'Bot',environment:'production',is_enabled:true,is_default:true,ready:true,health:{status:'healthy',message:'',checked_at:null},secrets:{token:'••••'}}]);
 assert.equal(rows[0]?.display_name,'Bot');
 assert.equal(backupListSchema.parse({results:[]}).results.length,0);
 assert.deepEqual(['failed','unknown','delivered','skipped'].map(operationTone),['danger','warning','success','neutral']);
});

test('platform monitor texts exist in the four languages',()=>{
 const keys=Object.keys(monitorMessages['pt-BR']).sort();
 for(const language of ['en','es','pt-PT'] as const)assert.deepEqual(Object.keys(monitorMessages[language]).sort(),keys);
});
