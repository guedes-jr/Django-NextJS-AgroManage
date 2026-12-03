import {z} from 'zod';
import {DAIRY_SEGMENT, hasSegment, type User} from '../auth/contracts';
import {canReadInventory} from '../inventory/contracts';
import {canReadCattle} from '../cattle/contracts';

export const reportKinds=['low-stock','expiry','herd','dairy'] as const;
export type ReportKind=typeof reportKinds[number];
export function canReadReport(user:User,kind:ReportKind){
 if(user.force_password_change||user.is_platform_staff||user.affiliate_portal_only)return false;
 if(kind==='herd')return ['admin','manager'].includes(user.access.role)&&canReadCattle(user);
 // Pecuária leiteira › Relatórios: same rule as the web page (manager/admin with the dairy segment).
 if(kind==='dairy')return ['admin','manager'].includes(user.access.role)&&canReadCattle(user)&&hasSegment(user.access,DAIRY_SEGMENT);
 return canReadInventory(user);
}
export function canUseReports(user:User){return reportKinds.some(kind=>canReadReport(user,kind));}
const n=z.number();
export const lowStockSchema=z.object({items:z.array(z.object({id:z.string(),name:z.string(),category:z.string().optional(),unit:z.string().optional(),current_quantity:n,min_stock:n,needed:n,urgency:z.enum(['critical','warning'])})),total:n,critical:n,warning:n});
const lotRow=z.object({id:z.string(),item_id:z.string().optional(),item_name:z.string(),lote_code:z.string().optional(),quantity:n,expiry_date:z.iso.date(),days_until_expiry:n.optional(),total_value:n.optional(),urgency:z.string().optional()});
export const expirySchema=z.object({expiring:z.array(lotRow),expired:z.array(lotRow),total_expiring:n,total_expired:n,total_expiring_value:n.optional(),total_expired_value:n.optional()});
const group=z.object({total:n.nullable(),batches:n.nullable()});
export const herdInventorySchema=z.object({items:z.array(z.object({id:z.string(),farm:z.string(),species:z.string(),batch_code:z.string(),name:z.string().nullable().optional(),category:z.string().nullable().optional(),quantity:n,status_display:z.string().optional(),avg_weight:n.nullable().optional()})),by_species:z.array(group.extend({species:z.string()})),by_farm:z.array(group.extend({farm:z.string()}))});
export type LowStockReport=z.infer<typeof lowStockSchema>;
export type ExpiryReport=z.infer<typeof expirySchema>;
export type HerdInventoryReport=z.infer<typeof herdInventorySchema>;

/* Pecuária leiteira › Relatórios (API livestock/cattle/dairy-reports/<tab>/). */
export const dairyReportTabs=['resumo','indicadores','custo','vacas','reproducao','leite','tanque','alimentacao','rebanho','medicamentos'] as const;
export type DairyReportTab=typeof dairyReportTabs[number];
export const dairyReportPeriods=['30','90','365','all'] as const;
export type DairyReportPeriod=typeof dairyReportPeriods[number];
export const dairyCowFilters = ['all','lactating','pregnant','open','inseminated','dry','heifers'] as const;
export const dairyCowOrders = ['name','identifier','dim','milk','open_days','calvings'] as const;
export const dairyReportQuerySchema = z.object({
 farm: z.uuid().optional(), period: z.enum(dairyReportPeriods), search: z.string().trim().max(100).optional(),
 filter: z.enum(dairyCowFilters).optional(), order: z.enum(dairyCowOrders).optional(), page: z.int().positive().optional(),
});
export type DairyReportQuery = z.infer<typeof dairyReportQuerySchema>;
export function canWriteDairyCosts(user: User) {
 return canReadReport(user, 'dairy') && !user.access.read_only;
}
const text = z.string();
const amount = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const optionalAmount = amount.nullable();
const count = z.int().nonnegative();
const date = z.iso.date();
const header = z.object({
 animals:count, lactating:count, pregnant:count, cows:count, pregnant_cows:count, pregnancy_rate:optionalAmount,
 period:z.object({start:date.nullable(),end:date,days:count.nullable()}),
});
const monthly = z.array(z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),inseminations:count,pregnancies:count,births:count}));
const indicator = z.object({
 key:text, value:optionalAmount, unit:text, target:text.nullable(), status:z.enum(['good','attention','follow','no_data']),
});
const medicine = z.object({name:text,value:amount});
const named = z.object({name:text,count});
const procedure = named.extend({value:amount});
const aged = z.object({years:z.int(),months:z.int()}).nullable();
const animal = z.object({id:z.uuid(),identifier:text,name:text,category:text.nullable(),situation:text,batch:text,breed:text});
const cow = animal.extend({expected_birth:date.nullable(), age:aged,on_farm:aged,calvings:count,
 dim:z.int().nullable(), milk_today:optionalAmount, open_days:z.int().nullable(), inseminations:count.nullable()});
const milkRow = z.object({id:z.uuid(),identifier:text,name:text,morning:amount,afternoon:amount,evening:amount,discarded:amount,total:amount});
const tiles = z.record(text,z.union([amount,z.number(),z.null()]));
const pager = {count,page:z.int().positive(),next:z.boolean()};
const periodResult = z.object({revenue:amount,feed:amount,reproduction_medicines:amount,margin:amount});
const money = z.string().regex(/^\d{1,10}([.,]\d{1,2})?$/);
export const dairyCostsSchema = z.object({labor:money,energy:money,veterinary:money,maintenance:money,other:money});
export type DairyCosts = z.infer<typeof dairyCostsSchema>;

export const dairyReportSchema = z.discriminatedUnion('tab', [
 z.object({tab:z.literal('resumo'),header,monthly,
  composition:z.array(z.object({key:text,count})),attention:z.object({overdue:count}),herd:z.object({cows:count,heifers:count}),
  reproduction:z.object({inseminations:count,confirmed:count,empty:count,births:count,losses:count,dry_offs:count}),
  money:z.object({revenue:amount,sold_liters:amount,feed_cost:amount,feed_kg:amount,reproduction_cost:amount,medicine_cost:amount,
   reproduction_entries:count,margin:amount,missing_cost_count:count}),
 }),
 z.object({tab:z.literal('indicadores'),header,tiles,quick:z.array(indicator),
  sections:z.array(z.object({key:text,rows:z.array(indicator)})),over_305:count,
  lactation_phases:z.array(z.object({phase:text,cows:count,share:optionalAmount,milk:optionalAmount})),
 }),
 z.object({tab:z.literal('custo'),header,monthly_costs:dairyCostsSchema,period_days:count,liters:amount,
  cost_per_liter:optionalAmount,cost_per_kg:optionalAmount,price:optionalAmount,profit_per_liter:optionalAmount,can_calculate:z.boolean(),
  rows:z.array(z.object({key:text,value:amount,per_liter:optionalAmount})),
 }),
 z.object({tab:z.literal('vacas'),header,tiles,...pager,results:z.array(cow)}),
 z.object({tab:z.literal('reproducao'),header,tiles,monthly,progress:z.record(text,count),sires:z.array(named),procedures:z.array(procedure),
  expected_births:z.array(z.object({id:z.uuid(),identifier:text,name:text,date,days:count})),
 }),
 z.object({tab:z.literal('leite'),header,tiles,day:date,top:z.array(milkRow),rows:z.array(milkRow),has_evening:z.boolean(),
  reconciliation:z.record(text,amount),
 }),
 z.object({tab:z.literal('tanque'),header,tiles,
  per_delivery:z.array(z.object({date,liters:amount})),
  quality:z.array(z.object({date,tank:text,scc:count.nullable(),tbc:count.nullable(),fat:optionalAmount,protein:optionalAmount,temperature:optionalAmount,antibiotics:text})),
  deliveries:z.array(z.object({date,buyer:text,liters:amount,price:optionalAmount,amount:optionalAmount})),
 }),
 z.object({tab:z.literal('alimentacao'),header,tiles,
  by_feed:z.array(z.object({name:text,kg:amount,cost:amount})),
  by_target:z.array(z.object({target:text,feeds:z.array(z.object({name:text,kg:amount}))})),
  restock:z.array(z.object({name:text,stock:amount,minimum:amount,unit:text})),
 }),
 z.object({tab:z.literal('rebanho'),header,tiles,...pager,results:z.array(animal),by_batch:z.array(named),by_breed:z.array(named)}),
 z.object({tab:z.literal('medicamentos'),header,tiles,result:periodResult,procedures:z.array(procedure),by_medicine:z.array(medicine),
  stock:z.array(z.object({name:text,stock:amount,minimum:amount,unit:text,low:z.boolean()})),
  movements:z.array(z.object({date,item:text,kind:text,quantity:amount,unit:text,value:amount})),
 }),
]);
export type DairyReport = z.infer<typeof dairyReportSchema>;
