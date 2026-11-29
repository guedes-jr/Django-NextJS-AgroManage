import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isOrganizationSetupPending,userSchema} from '../src/features/auth/contracts';
import {setupMessages} from '../src/features/onboarding/messages';

const base={id:'00000000-0000-4000-8000-000000000001',full_name:'Fundador',email:'f@example.com',force_password_change:false,is_platform_staff:false,affiliate_portal_only:false};
const access={role:'admin',can_manage_users:true,can_view_financial:true,can_operate_crops:false,livestock_species:null,read_only:false};

test('setup step shows only while the backend marks it pending',()=>{
  assert.equal(isOrganizationSetupPending(userSchema.parse({...base,access:{...access,organization_setup:'pending'}})),true);
  assert.equal(isOrganizationSetupPending(userSchema.parse({...base,access:{...access,organization_setup:null}})),false);
  assert.equal(isOrganizationSetupPending(userSchema.parse({...base,access})),false);
});

test('setup texts exist in every language',()=>{
  for(const copy of Object.values(setupMessages))assert.ok(copy.title&&copy.save&&copy.later&&copy.failed);
});
