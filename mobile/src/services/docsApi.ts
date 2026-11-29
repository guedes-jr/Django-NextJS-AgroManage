import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {improvementSchema,wikiFavoriteSchema} from '../features/docs/contracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};

export function createDocsEndpoints(http:AxiosInstance,options:Options){
 return {
  async wikiFavorites(tokens:Tokens,language:Language,signal?:AbortSignal){return z.array(wikiFavoriteSchema).parse((await http.get('wiki/favorites/',{...options(language,tokens.access),signal})).data);},
  async improvementRequests(tokens:Tokens,language:Language,signal?:AbortSignal){return z.array(improvementSchema).parse((await http.get('wiki/improvements/',{...options(language,tokens.access),signal})).data);},
 };
}
