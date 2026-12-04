import assert from 'node:assert/strict';
import {test} from 'node:test';
import {backupOverviewSchema,backupPolicyInputSchema,canManageBackup,errorKey} from '../src/features/backup/contracts';
import {backupMessages} from '../src/features/backup/messages';

test('backup is managed only by the organization administrator',()=>{
 assert.equal(canManageBackup('admin'),true);
 for(const role of ['manager','operator','veterinarian'])assert.equal(canManageBackup(role),false);
});

test('backup policy input rejects invalid hours and unknown fields',()=>{
 assert.equal(backupPolicyInputSchema.safeParse({hour:23}).success,true);
 assert.equal(backupPolicyInputSchema.safeParse({hour:24}).success,false);
 assert.equal(backupPolicyInputSchema.safeParse({retention:5}).success,false);
});

test('backup overview parses and unknown error codes fall back',()=>{
 const run={id:'3f0c1c4e-2b7a-4c8e-9a51-6f1d2e3a4b5c',status:'failed',trigger:'manual',error_stage:'transfer',error_code:'http_500',size:null,destination:'Google Drive',created_at:'2026-11-28T10:00:00Z',verified_at:null};
 const value=backupOverviewSchema.parse({policy:{enabled:true,frequency:'daily',hour:2,weekday:6,retention:30},destination:'Google Drive',next_run_at:null,last_verified:null,runs:[run],alerts:[],storage:{verified_count:3,verified_bytes:3072}});
 assert.equal(value.runs[0]?.status,'failed');
 assert.deepEqual(value.storage,{verified_count:3,verified_bytes:3072});
 assert.equal(errorKey('http_500'),'other');
 assert.equal(errorKey('quota_exceeded'),'quota_exceeded');
});

test('backup messages exist in the four languages',()=>{
 const keys=Object.keys(backupMessages['pt-BR']).sort();
 for(const language of ['en','es','pt-PT'] as const){
  assert.deepEqual(Object.keys(backupMessages[language]).sort(),keys);
  assert.deepEqual(Object.keys(backupMessages[language].error).sort(),Object.keys(backupMessages['pt-BR'].error).sort());
 }
});
