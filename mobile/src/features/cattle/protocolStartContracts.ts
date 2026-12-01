import {z} from 'zod';
import {productionSchema} from './contracts';
import {occurrenceOptionsSchema,occurrenceMemberSchema} from './occurrenceContracts';
import {addDays} from './dairyReproductionContracts';

export {canWriteOccurrence as canStartProtocol} from './occurrenceContracts';

export const standardManagementDays=[10,11] as const;
const managementDaysSchema=z.literal(standardManagementDays);
export type ManagementDays=z.infer<typeof managementDaysSchema>;
const standardProtocolSchema=z.object({
 management_days:managementDaysSchema,
 steps:z.array(z.object({day:z.number().int(),name:z.string().min(1)})).length(3),
}).refine(value=>[0,value.management_days-2,value.management_days].every((day,index)=>value.steps[index]?.day===day));
export const protocolStartOptionsSchema=occurrenceOptionsSchema.extend({standard_protocols:z.array(standardProtocolSchema).optional()});
export type ProtocolStartOptions=z.infer<typeof protocolStartOptionsSchema>;
export const protocolStartAnimalSchema=z.object({id:z.uuid(),farm:z.uuid(),identifier:z.string(),purpose:z.enum(['beef','dairy','dual']),entry_date:z.iso.date().nullable(),version:z.iso.datetime({offset:true})});
export type ProtocolStartAnimal=z.infer<typeof protocolStartAnimalSchema>;
const cycleStatusSchema=z.enum(['cycling','not_cycling']);
export type ProtocolCycleStatus=z.infer<typeof cycleStatusSchema>;
export const protocolStartInputSchema=z.object({
 farm:z.uuid(),production:productionSchema,animal:z.uuid(),animal_version:z.iso.datetime({offset:true}),
 protocol:z.uuid().optional(),protocol_version:z.number().int().positive().optional(),management_days:managementDaysSchema.optional(),
 start_date:z.iso.date(),assigned_to:z.uuid(),request_key:z.uuid(),cycle_status:cycleStatusSchema.optional(),
}).refine(value=>value.management_days===undefined
 ? value.protocol!==undefined&&value.protocol_version!==undefined
 : value.production==='dairy'&&value.cycle_status!==undefined&&value.protocol===undefined&&value.protocol_version===undefined);
export type ProtocolStartInput=z.infer<typeof protocolStartInputSchema>;
export const protocolStartReviewSchema=z.object({
 farm:z.object({id:z.uuid(),name:z.string()}),production:productionSchema,animal:protocolStartAnimalSchema,
 protocol:z.object({id:z.uuid(),name:z.string(),version:z.number().int().positive()}),assigned_to:occurrenceMemberSchema,
 start_date:z.iso.date(),cycle_status:cycleStatusSchema.optional(),management_days:managementDaysSchema.optional(),
 steps:z.array(z.object({number:z.number().int().nonnegative(),name:z.string(),day:z.number().int().min(0).max(365),due_date:z.iso.date()})).min(1).max(30),
 command:protocolStartInputSchema,preview_token:z.string().min(1).max(60000),
}).refine(value=>value.steps.every((step,index)=>
 step.number===index&&step.due_date===addDays(value.start_date,step.day)&&(index===0||step.day>=value.steps[index-1]!.day)));
export type ProtocolStartReview=z.infer<typeof protocolStartReviewSchema>;
export const protocolStartKey=(value:ProtocolStartInput)=>JSON.stringify(protocolStartInputSchema.parse(value));

export function validateProtocolStart(review:ProtocolStartReview,input:ProtocolStartInput){
 const days=input.management_days;
 const sameProtocol=days===undefined
   ? review.protocol.id===input.protocol&&review.protocol.version===input.protocol_version
   : review.steps.length===3&&[0,days-2,days].every((day,index)=>review.steps[index]?.day===day);
 if(review.cycle_status!==input.cycle_status||review.management_days!==days||!sameProtocol
   ||review.animal.purpose!==input.production||protocolStartKey(review.command)!==protocolStartKey(input)
   ||review.farm.id!==input.farm||review.animal.farm!==input.farm||review.production!==input.production
   ||review.animal.id!==input.animal||review.animal.version!==input.animal_version
   ||review.assigned_to.id!==input.assigned_to||review.start_date!==input.start_date
   ||review.animal.entry_date&&input.start_date<review.animal.entry_date)throw Error('protocol review');
 return review;
}
