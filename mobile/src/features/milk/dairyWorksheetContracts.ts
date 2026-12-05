import {z} from 'zod';

export const worksheetSessions=['morning','afternoon','evening'] as const;
export const worksheetSlots=['concentrate','silage','mineral'] as const;
export type WorksheetSlot=typeof worksheetSlots[number];
const decimal=z.string().regex(/^\d{1,7}(\.\d{1,2})?$/);
const received=z.string().regex(/^\d+(\.\d{1,2})?$/);
const revision=z.string().regex(/^[a-f0-9]{64}$/);
const feed=z.object({slot:z.enum(worksheetSlots),item:z.uuid(),quantity_kg:decimal.refine(value=>Number(value)>0)});
const values=z.object({
 morning:decimal,afternoon:decimal,evening:decimal,discarded_liters:decimal,oxytocin_ml:decimal,
 discard_reason:z.string().max(200),notes:z.string().max(2000),feeds:z.array(feed).max(3),
});
const row=values.extend({
 id:z.uuid(),farm:z.uuid(),identifier:z.string(),name:z.string(),farm_name:z.string(),
 recorded:z.boolean(),can_remove:z.boolean().default(false),expected_version:revision,
});
export const worksheetRoute=z.object({farm:z.uuid(),animal:z.uuid(),date:z.iso.date()});
export type WorksheetRoute=z.infer<typeof worksheetRoute>;
export const worksheetSchema=z.object({
 farm:z.uuid(),date:z.iso.date(),aggregate_mode:z.boolean(),results:z.array(row).max(1),
 products:z.array(z.object({id:z.uuid(),name:z.string(),stock_kg:received})),
 tanks:z.array(z.object({id:z.uuid(),name:z.string()})),
});
export type Worksheet=z.infer<typeof worksheetSchema>;
export type WorksheetValues=z.infer<typeof values>;
export const worksheetCommandSchema=z.object({
 mode:z.literal('individual'),farm:z.uuid(),date:z.iso.date(),tank:z.uuid().nullable(),request_key:z.uuid(),
 rows:z.tuple([values.extend({animal:z.uuid(),expected_version:revision,remove:z.boolean()})]),
}).refine(command=>{
 const item=command.rows[0];
 if(item.remove)return true;
 const total=worksheetSessions.reduce((sum,session)=>sum+Math.round(Number(item[session])*100),0);
 const discarded=Math.round(Number(item.discarded_liters)*100);
 return discarded<=total&&(!discarded||!!item.discard_reason.trim())&&new Set(item.feeds.map(feed=>feed.slot)).size===item.feeds.length;
});
export type WorksheetCommand=z.infer<typeof worksheetCommandSchema>;
const receipt=z.object({saved:z.literal(true),farm:z.uuid(),date:z.iso.date(),request_key:z.uuid(),animals:z.literal(1),received_liters:received});
export function worksheetReceipt(value:unknown,command:WorksheetCommand){
 const result=receipt.parse(value);
 if(result.farm!==command.farm||result.date!==command.date||result.request_key!==command.request_key)throw Error('worksheet receipt scope');
 return result;
}
export function worksheetDecimal(value:string){
 const normalized=value.trim().replace(',','.');
 return normalized===''?'0':normalized;
}
