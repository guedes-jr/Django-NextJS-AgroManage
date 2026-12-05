import type {AxiosInstance} from 'axios';
import {isAxiosError} from 'axios';
import type {Language} from '../i18n/messages';
import {PlanUpgradeStale,planUpgradePreviewSchema,planUpgradeResultSchema,planUsageSchema,type PlanUpgradePreview} from '../features/billing/planUsageContracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};
const path='organizations/me/subscription/plan-usage/';
export function createPlanUsageEndpoints(http:AxiosInstance,options:Options){
 return {
  async planUsage(tokens:Tokens,language:Language,signal?:AbortSignal){
   return planUsageSchema.parse((await http.get(path,{...options(language,tokens.access),signal})).data);
  },
  async planUpgradePreview(tokens:Tokens,language:Language,segment:string){
   return planUpgradePreviewSchema.parse((await http.post(path,{segment_code:segment},options(language,tokens.access))).data);
  },
  async planUpgradeConfirm(tokens:Tokens,language:Language,values:PlanUpgradePreview){
   try{
    return planUpgradeResultSchema.parse((await http.post(path,{segment_code:values.segment_code,tier:values.tier,prorated_amount:values.prorated_amount,confirm:true},options(language,tokens.access))).data);
   }catch(error){
    if(isAxiosError(error)&&error.response?.status===409&&error.response.data?.preview)throw new PlanUpgradeStale(planUpgradePreviewSchema.parse(error.response.data.preview));
    throw error;
   }
  },
 };
}
