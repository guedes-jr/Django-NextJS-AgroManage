import {z} from 'zod';
import type {User} from '../auth/contracts';

/** Operators only receive name/language from the API; admins and managers see the full record, only admins edit. */
export function canReadOrganization(user:User){return !user.force_password_change&&!user.is_platform_staff&&!user.affiliate_portal_only&&['admin','manager'].includes(user.access.role);}
export function canEditOrganization(user:User){return canReadOrganization(user)&&user.access.role==='admin'&&!user.access.read_only;}
const s=z.string().nullable().optional();
export const paymentMethods=['pix','boleto','credit_card'] as const;
const money=z.union([z.string(),z.number()]).nullable().optional();
/** Itemized monthly amount (apps/billing/pricing.py): segments minus discounts, never negative. */
const discountLine=z.object({id:z.string(),description:z.string(),kind:z.string(),source:z.string(),amount:z.string()});
export const priceSchema=z.object({
 currency:z.string().default('BRL'),billing_cycle:z.string().optional(),gross:z.string(),subtotal:z.string(),discount_total:z.string(),total:z.string(),
 lines:z.array(z.object({segment_code:z.string(),name:z.string(),tier_label:z.string(),base:z.string(),on_request:z.boolean().optional().default(false),total:z.string(),discounts:z.array(discountLine).default([])})),
 subscription_discounts:z.array(discountLine).default([]),
});
export type Price=z.infer<typeof priceSchema>;
export const organizationSchema=z.object({
 id:z.uuid(),name:z.string(),document:s,plan_display:s,language:z.string(),status_display:s,email:s,phone:s,address:s,farms_count:z.number().nullable().optional(),storage_used:z.number().nullable().optional(),
 contacts:z.array(z.object({id:z.string(),label:s,tipo:s,kind:s,value:s,valor:s}).passthrough()).optional().default([]),
 addresses:z.array(z.object({id:z.string()}).passthrough()).optional().default([]),
 subscription:z.object({status:s,plan_name:s,billing_cycle:s,preferred_payment_method:s,payment_methods:z.array(z.string()).optional(),trial_ends_at:s,current_period_ends_at:s,items:z.array(z.object({id:z.string(),segment_code:s,segment_name:s,tier_label:s,final_monthly_price:money}).passthrough()).optional().default([]),price:priceSchema.nullable().optional()}).passthrough().nullable().optional(),
});

/** Coupon codes: letters, digits, hyphen and underscore (same rule as the platform). */
export const couponSchema=z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/);
/** Every discount applied to the subscription with the line it belongs to (segment or whole subscription). */
export function priceDiscounts(price:Price,subscriptionLabel:string){
 return [...price.lines.flatMap(line=>line.discounts.map(row=>({...row,scope:line.name}))),...price.subscription_discounts.map(row=>({...row,scope:subscriptionLabel}))];
}
export type Organization=z.infer<typeof organizationSchema>;
/** Plan invoices (GET organizations/me/invoices/): admin and manager, same as the web Plan panel. */
export const planInvoicesSchema=z.object({subscription_status:s,results:z.array(z.object({
 id:z.string(),number:z.string(),status:z.string(),due_date:z.string(),total:z.string(),balance:z.string(),overdue:z.boolean(),payment_url:z.string().optional().default(''),card_payment_pending:z.boolean().optional(),payment_method:z.enum(paymentMethods).nullable().optional(),paid_at:s,notes:z.string().optional().default(''),
}).passthrough()),
 /** Next cycle the customer can generate now to pay in advance (no open invoice). */
 advance:z.object({total:z.string(),period_start:z.string(),period_end:z.string(),unpriced:z.array(z.string()).default([])}).nullable().optional(),
 /** Next cycle start and, with automatic invoicing on, the day its invoice is generated. */
 next_cycle:z.object({period_start:z.string(),total:z.string(),automatic:z.boolean(),issue_date:z.string().nullable()}).nullable().optional(),
 missing_document:z.boolean().optional(),
});
export type PlanInvoices=z.infer<typeof planInvoicesSchema>;
/** Methods enabled in the organization's gateway (``subscription.payment_methods``); all when the API does not send them. */
export function enabledPaymentMethods(subscription:unknown){
  const value=(subscription as {payment_methods?:unknown}|null|undefined)?.payment_methods;
  return Array.isArray(value)?paymentMethods.filter(method=>value.includes(method)):[...paymentMethods];
}
export type PaymentMethod=typeof paymentMethods[number];
/** GET organizations/me/invoices/<id>/payment/?method=: links and codes from the gateway. */
export const invoicePaymentSchema=z.object({method:z.enum(paymentMethods),amount:z.string(),number:z.string().optional(),payment_url:z.string().optional().default(''),bank_slip_url:z.string().optional().default(''),
 digitable_line:z.string().optional().default(''),due_date:z.string().optional().default(''),pix_copy_paste:z.string().optional().default(''),pix_qr_image:z.string().optional().default(''),expires_at:z.string().optional().default('')}).passthrough();
export type InvoicePayment=z.infer<typeof invoicePaymentSchema>;
export type InvoiceState='open'|'overdue'|'paid'|'void';
export function invoiceState(row:PlanInvoices['results'][number]):InvoiceState{return row.status==='paid'?'paid':row.overdue?'overdue':row.status==='void'||row.status==='uncollectible'?'void':'open';}
/** Only gateway links on https are opened outside the app. */
export function safePaymentUrl(value:string){try{const url=new URL(value);return url.protocol==='https:'?url.href:null;}catch{return null;}}
export const organizationUpdateSchema=z.object({name:z.string().trim().min(2).max(255),email:z.union([z.literal(''),z.email()]),phone:z.string().trim().max(30),document:z.string().trim().max(20).optional()});
export type OrganizationUpdate=z.input<typeof organizationUpdateSchema>;
/** Human-readable line for an address returned by the API, whatever its naming. */
export function addressLine(row:Record<string,unknown>){
 const pick=(...keys:string[])=>keys.map(k=>row[k]).find(v=>typeof v==='string'&&v.trim()) as string|undefined;
 return [pick('street','logradouro'),pick('number','numero'),pick('district','bairro'),pick('city','cidade'),pick('state','estado'),pick('zip_code','cep')].filter(Boolean).join(' · ');
}
