import {z} from 'zod';

// Weekly summary (backend apps/reports/weekly_summary.py); the same values as Web and the weekly e-mail.
const change=z.number().nullable();
export const weeklySummarySchema=z.object({
 period:z.object({start:z.string(),end:z.string(),previous_start:z.string(),previous_end:z.string()}),
 farm:z.object({id:z.uuid(),name:z.string()}).nullable(),notices:z.array(z.string()),
 production:z.array(z.object({activity:z.string(),unit:z.string(),current:z.string(),previous:z.string(),change_percent:change}).loose()),
 consumption:z.array(z.object({item:z.string(),name:z.string(),unit:z.string(),current:z.string(),previous:z.string(),change_percent:change}).loose()),
 occurrences:z.object({new:z.number(),open:z.number(),items:z.array(z.object({id:z.string(),date:z.string(),description:z.string(),responsible:z.string().nullable()}).loose())}),
 purchases:z.object({low_stock:z.array(z.object({id:z.string(),name:z.string(),unit:z.string(),balance:z.string(),minimum:z.string(),planned_purchase:z.object({expected_date:z.iso.date(),quantity:z.string().nullable()}).nullable().optional()}).loose()),low_stock_total:z.number(),
  payables:z.array(z.object({id:z.string(),description:z.string(),due_date:z.string(),amount:z.string()}).loose())}),
 overdue_tasks:z.object({total:z.number(),items:z.array(z.object({id:z.string(),title:z.string(),due_date:z.string(),responsible:z.string().nullable()}).loose())}),
}).loose();
export type WeeklySummary=z.infer<typeof weeklySummarySchema>;
export const canReadWeeklySummary=(role:string)=>role==='admin'||role==='manager';

/** Expected date N days ahead in local time (planned purchase quick choices). */
export function plannedDate(days:number,now=new Date()){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+days);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
