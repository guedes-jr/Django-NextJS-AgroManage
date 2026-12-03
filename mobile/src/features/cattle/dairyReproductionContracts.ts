import {z} from 'zod';

/** Dairy reproduction (backend apps/livestock/dairy_reproduction.py): only cattle_purpose "dairy". */
export const dairyStepKinds=['protocol_step','inseminate','diagnosis','dry_off','prepartum','birth','weaning','breed'] as const;
export const dairySituations=['calf','male','in_heat','inseminated','lactating_pregnant','prepartum','dry_pregnant','pregnant','in_protocol','postpartum','lactating_open','dry_open','ready','heifer','open'] as const;
export const dairyActions=['protocol_step','start_protocol','mating','heat','cancel_heat','breeding_exam','diagnosis','birth','abortion','dry_off','weaning','vaccination','health','weighing','move_batch','sale','cull','death'] as const;
export const cullReasons=['low_production','reproductive','health','age','behavior','other'] as const;
export const dairyIndexKeys=['first_service_conception','services_per_conception','days_open','calving_interval','heat_detection','pregnancy_loss'] as const;
export const dairyPhases=['heifers','cows','covered','pregnant','lactating','dry','calves'] as const;
export type DairyStepKind=typeof dairyStepKinds[number];
export type DairySituation=typeof dairySituations[number];
export type DairyAction=typeof dairyActions[number];
export type DairyPhase=typeof dairyPhases[number];

export const dairyStepSchema=z.object({kind:z.enum(dairyStepKinds),date:z.iso.date(),overdue:z.boolean(),title:z.string().optional(),run:z.uuid().optional(),
 step:z.uuid().optional(),instructions:z.string().optional(),start_date:z.iso.date().optional(),is_insemination:z.boolean().optional()}).nullable();
export type DairyStep=z.infer<typeof dairyStepSchema>;
export const dairyDueBuckets=['overdue','today','soon','later'] as const;
const dueCount=z.number().int().nonnegative();
export const dairyAlertPreferenceSchema=z.object({action:z.enum(['dismiss','snooze']),alert_key:z.string().regex(/^[0-9a-f]{64}$/),snapshot_date:z.iso.date()});
export type DairyAlertPreference=z.infer<typeof dairyAlertPreferenceSchema>;
export const dairyPendingSchema=z.object({
  count:z.number().int().nonnegative(),
  snapshot_date:z.iso.date().optional(),
  due_counts:z.record(z.enum(dairyDueBuckets),dueCount).optional(),
  results:z.array(z.object({
    id:z.uuid(),identifier:z.string(),name:z.string(),farm:z.uuid(),farm_name:z.string(),
    next_step:dairyStepSchema,
    due_bucket:z.enum(dairyDueBuckets).optional(),
    alert_key:dairyAlertPreferenceSchema.shape.alert_key.optional(),
  })),
});
export const dairyProtocolStageSchema=z.object({step:z.uuid(),date:z.iso.date(),title:z.string(),instructions:z.string().optional(),start_date:z.iso.date()});
export type DairyProtocolStage=z.infer<typeof dairyProtocolStageSchema>;
const stageInput=z.object({step:z.uuid(),expected_date:z.iso.date(),date:z.iso.date()});
export const dairyProtocolStageInputSchema=z.discriminatedUnion('outcome',[
 stageInput.extend({outcome:z.literal('done'),cost:z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).optional()}).strict(),
 stageInput.extend({outcome:z.literal('rescheduled'),notes:z.string().trim().max(1000)}).strict(),
]).refine(value=>value.outcome==='done'||value.date!==value.expected_date);
const nullableNumber=z.union([z.number(),z.string()]).nullable();
const indexSchema=z.object({value:z.string().nullable(),goal:z.string(),direction:z.enum(['min','max']),status:z.enum(['met','near','off','no_data']),sample:z.number().int().nonnegative()});
export const dairySummarySchema=z.object({
  today:z.iso.date(),
  counts:z.record(z.string(),z.number()),
  pregnancy_rate:z.string().nullable(),
  alerts:z.array(z.object({kind:z.enum(dairyStepKinds),count:z.number().int(),days_late:z.number().int()})),
  upcoming:z.array(z.object({date:z.iso.date(),kind:z.enum(dairyStepKinds),count:z.number().int()})),
  indices:z.object({period_start:z.iso.date(),period_end:z.iso.date(),...Object.fromEntries(dairyIndexKeys.map(key=>[key,indexSchema])) as Record<typeof dairyIndexKeys[number],typeof indexSchema>}),
});
export type DairySummary=z.infer<typeof dairySummarySchema>;
export const dairyKpisSchema=z.object({count:z.number().int().nonnegative(),kpis:z.record(z.string(),nullableNumber)});
export const dairyActionsSchema=z.object({primary:z.enum(dairyActions).nullable(),items:z.array(z.enum(dairyActions))});
export const dairyRecordSchema=z.object({
  id:z.uuid(),identifier:z.string(),name:z.string(),farm:z.uuid(),farm_name:z.string(),batch_code:z.string(),category:z.string(),gender:z.string(),
  situation:z.enum(dairySituations),next_step:dairyStepSchema,lactation_number:z.number().int(),dim:z.number().int().nullable(),
  expected_birth_date:z.iso.date().nullable(),gestation_days:z.number().int().nullable(),days_dry:z.number().int().nullable(),
  breed_name:z.string(),birth_date:z.iso.date().nullable(),age_days:z.number().int().nullable(),days_on_farm:z.number().int().nullable(),origin:z.enum(['born','purchased']),
  births:z.number().int(),calves:z.number().int(),dam_identifier:z.string(),sire:z.string(),notes:z.string(),
  last_procedure:z.object({title:z.string(),date:z.iso.date()}).nullable(),actions:dairyActionsSchema,batch:z.uuid().nullable(),
  reproduction:z.object({last_mating_date:z.iso.date().nullable(),mating_type:z.enum(['natural','ai','iatf']).nullable(),sire_or_semen:z.string(),
    expected_dry_off_date:z.iso.date().nullable(),losses:z.number().int(),heats:z.number().int(),protocols:z.number().int()}),
  weights:z.object({current:z.string().nullable(),last_date:z.iso.date().nullable(),gain:z.object({kg:z.string(),per_day:z.string()}).nullable()}),
  health:z.array(z.object({date:z.iso.date().nullable(),title:z.string(),kind:z.string()})),
});
export const dairyVaccineDoseTypes=['unica','primeira','segunda','terceira','reforco'] as const;
const dairyVaccineDoseSchema=z.object({
 vaccine_item:z.uuid().nullable(),vaccine_name:z.string().trim().max(100),
 dosage_ml:z.string().regex(/^\d{1,4}(?:\.\d{1,2})?$/).refine(value=>Number(value)>0).nullable(),
 dose_type:z.enum(dairyVaccineDoseTypes),
}).refine(row=>row.vaccine_item?!!row.dosage_ml&&!row.vaccine_name:!!row.vaccine_name);
export const dairyVaccinationInputSchema=z.object({
 request_key:z.uuid(),application_date:z.iso.date(),notes:z.string().trim().max(2000),doses:z.array(dairyVaccineDoseSchema).min(1).max(20),
}).refine(({doses})=>new Set(doses.map(row=>row.vaccine_item??row.vaccine_name.toLowerCase())).size===doses.length);
export type DairyVaccinationInput=z.infer<typeof dairyVaccinationInputSchema>;
export const dairyBreedingExamResults=['wait','release_iatf','release_insemination'] as const;
export type DairyBreedingExamResult=typeof dairyBreedingExamResults[number];
export type DairyRecord=z.infer<typeof dairyRecordSchema>;
export const medicationLotSchema=z.object({id:z.uuid(),label:z.string(),unit:z.string(),expiry:z.iso.date().nullable(),balance:z.coerce.number(),withdrawal_days:z.number().int().nonnegative()});
export type MedicationLot=z.infer<typeof medicationLotSchema>;
export const dryOffInputSchema=z.object({date:z.iso.date(),notes:z.string().trim().min(1).max(2000),inventory_lot:z.uuid().nullable(),inventory_quantity:z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).nullable(),
  milk_withdrawal_until:z.iso.date().nullable(),meat_withdrawal_until:z.iso.date().nullable()})
  .refine(value=>!!value.inventory_lot===!!value.inventory_quantity)
  .refine(value=>[value.milk_withdrawal_until,value.meat_withdrawal_until].every(day=>!day||day>=value.date));
export type DryOffInput=z.infer<typeof dryOffInputSchema>;
export const dairyGoalSchema=z.object({key:z.enum(dairyIndexKeys),value:z.string(),default:z.string(),direction:z.enum(['min','max']),min:z.string(),max:z.string()});
export type DairyGoal=z.infer<typeof dairyGoalSchema>;
export const saleInputSchema=z.object({date:z.iso.date(),buyer:z.string().trim().min(1).max(200),amount:z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).nullable(),
  weight_kg:z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).nullable(),price_per_kg:z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).nullable(),due_date:z.iso.date().nullable(),notes:z.string().max(2000)})
  .refine(value=>!!value.amount||!!value.weight_kg&&!!value.price_per_kg).refine(value=>!value.due_date||value.due_date>=value.date);
export type SaleInput=z.infer<typeof saleInputSchema>;
export const cullInputSchema=z.object({date:z.iso.date(),reason:z.enum(cullReasons),notes:z.string().max(2000)});
export type CullInput=z.infer<typeof cullInputSchema>;
export const dairyBatchSchema=z.object({id:z.uuid(),batch_code:z.string(),category:z.string(),gender:z.string(),cattle_purpose:z.string(),quantity:z.number().int()});
export type DairyBatch=z.infer<typeof dairyBatchSchema>;

/** Reproduction never crosses segments: a dual-purpose or beef animal is not part of dairy reproduction. */
export function ensureDairyRecord(record:DairyRecord,id:string){if(record.id!==id)throw Error('dairy record scope');return record;}
export function addDays(day:string,days:number){const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);}
