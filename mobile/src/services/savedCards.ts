import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {cardRegistrationSchema,savedCardSchema,savedCardsSchema,savedPaymentSchema,type CardRegistration} from '../features/billing/savedCardContracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};
const path='organizations/me/subscription/cards/';
export function createSavedCardEndpoints(http:AxiosInstance,options:Options){
 return {
  async savedCards(tokens:Tokens,language:Language,signal?:AbortSignal){
   return savedCardsSchema.parse((await http.get(path,{...options(language,tokens.access),signal})).data);
  },
  async registerSavedCard(tokens:Tokens,language:Language,input:CardRegistration){
   return savedCardSchema.parse((await http.post(path,cardRegistrationSchema.parse(input),options(language,tokens.access))).data);
  },
  async makeDefaultCard(tokens:Tokens,language:Language,id:string){
   return savedCardSchema.parse((await http.put(`${path}${z.uuid().parse(id)}/default/`,{},options(language,tokens.access))).data);
  },
  async removeSavedCard(tokens:Tokens,language:Language,id:string){
   await http.delete(`${path}${z.uuid().parse(id)}/`,options(language,tokens.access));
  },
  async payWithSavedCard(tokens:Tokens,language:Language,invoice:string,cardId:string,expectedAmount:string){
   return savedPaymentSchema.parse((await http.post(`organizations/me/invoices/${z.uuid().parse(invoice)}/saved-card/`,
    {card_id:z.uuid().parse(cardId),expected_amount:z.string().regex(/^\d+(?:\.\d{1,2})?$/).parse(expectedAmount)},{...options(language,tokens.access),timeout:105000})).data);
  },
 };
}
