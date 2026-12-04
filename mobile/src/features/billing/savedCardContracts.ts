import {z} from 'zod';

export const savedCardSchema=z.object({
 id:z.uuid(),last_four:z.string().regex(/^\d{4}$/),brand:z.string(),
 is_default:z.boolean(),last_used_at:z.string().nullable(),
});
export const savedCardsSchema=z.object({available:z.boolean(),cards:z.array(savedCardSchema)});
export const savedPaymentSchema=z.object({status:z.enum(['paid','pending'])});
export type SavedCard=z.infer<typeof savedCardSchema>;
export const cardRegistrationSchema=z.object({
 name:z.string().trim().min(1).max(100),
 number:z.string().regex(/^\d{13,19}$/),
 expiry_month:z.string().regex(/^(?:0?[1-9]|1[0-2])$/),
 expiry_year:z.string().regex(/^20\d\d$/),
 cvv:z.string().regex(/^\d{3,4}$/),
 document:z.string().regex(/^(?:\d{11}|\d{14})$/),
 email:z.email(),
 postal_code:z.string().regex(/^\d{8}$/),
 address_number:z.string().trim().min(1).max(20),
 phone:z.string().regex(/^\d{10,11}$/),
});
export type CardRegistration=z.input<typeof cardRegistrationSchema>;
export function cardLabel(card:SavedCard){return [card.brand,`•••• ${card.last_four}`].filter(Boolean).join(' ');}

export function isCardRegistrationFieldValid(field:keyof CardRegistration,draft:CardRegistration){
 return cardRegistrationSchema.shape[field].safeParse(draft[field]).success;
}

export function previewCardBrand(number:string){
 const prefix=Number(number.slice(0,4));
 if(number.startsWith('4'))return {name:'Visa',accent:'#2443a5'};
 if(/^5[1-5]/.test(number)||(prefix>=2221&&prefix<=2720))return {name:'Mastercard',accent:'#a84c25'};
 if(/^3[47]/.test(number))return {name:'American Express',accent:'#166c9f'};
 return {name:'',accent:'#2b8549'};
}
