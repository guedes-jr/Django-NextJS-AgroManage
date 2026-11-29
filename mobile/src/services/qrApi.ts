import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {inspectionInputSchema,inspectionListSchema,inspectionSchema,qrTargetSchema,type InspectionInput} from '../features/qr/contracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};

/** QR label reading and field inspections (backend apps/farms/qr_views.py). */
export function createQrEndpoints(http:AxiosInstance,options:Options){
 return {
  async resolveQr(tokens:Tokens,language:Language,token:string,signal?:AbortSignal){
   const value=z.string().regex(/^[A-Za-z0-9_-]{8,40}$/).parse(token);
   return qrTargetSchema.parse((await http.get(`farms/qr/${value}/`,{...options(language,tokens.access),signal})).data);
  },
  async inspections(tokens:Tokens,language:Language,kind:'asset'|'batch',objectId:string,signal?:AbortSignal){
   const rows=inspectionListSchema.parse((await http.get('farms/inspections/',{...options(language,tokens.access),params:{kind,object_id:z.uuid().parse(objectId)},signal})).data).results;
   if(rows.some(row=>row.object_id!==objectId))throw Error('inspection scope');
   return rows;
  },
  async recordInspection(tokens:Tokens,language:Language,input:InspectionInput){
   const value=inspectionInputSchema.parse(input);
   const row=inspectionSchema.parse((await http.post('farms/inspections/',value,options(language,tokens.access))).data);
   if(row.object_id!==value.object_id)throw Error('inspection scope');
   return row;
  },
 };
}
