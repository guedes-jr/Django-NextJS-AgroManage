import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {memberListSchema,memberOptionsSchema,memberSchema} from '../features/team/contracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};
export function createTeamEndpoints(http:AxiosInstance,options:Options){
 return {
  async teamMembers(tokens:Tokens,language:Language,signal?:AbortSignal){return memberListSchema.parse((await http.get('auth/members/',{...options(language,tokens.access),signal})).data);},
  async memberActivity(tokens:Tokens,language:Language,pageSize:number,signal?:AbortSignal){
   const response=await http.get('audit/logs/',{...options(language,tokens.access),params:{model_name:'User',page_size:pageSize},signal});
   return z.object({results:z.array(z.object({id:z.string(),action:z.string(),object_id:z.string(),created_at:z.string()}))}).parse(response.data).results;
  },
  async memberOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return memberOptionsSchema.parse((await http.get('auth/operator-options/',{...options(language,tokens.access),signal})).data);},
  async createMember(tokens:Tokens,language:Language,body:Record<string,unknown>){return memberSchema.parse((await http.post('auth/members/create/',body,options(language,tokens.access))).data);},
  async updateMember(tokens:Tokens,language:Language,id:string,body:Record<string,unknown>){z.uuid().parse(id);return memberSchema.parse((await http.patch(`auth/members/${id}/`,body,options(language,tokens.access))).data);},
 };
}
