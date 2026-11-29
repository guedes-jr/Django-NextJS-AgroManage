import {AxiosError,AxiosHeaders,type AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {aiMessageSchema,askResultSchema,askSchema,conversationDetailSchema,conversationPageSchema,conversationSchema,quotaSchema} from '../features/assistant/contracts';

type Tokens={access:string};
const pollSchema=z.object({status:z.string(),error_code:z.string(),detail:z.string().default(''),blocked:z.boolean().default(false),message:aiMessageSchema.loose().nullable(),quota:z.unknown()});
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};

/** AI assistant endpoints (`/ai/…`) shared with the web; quota and safety stay on the server. */
export function createAssistantEndpoints(http:AxiosInstance,options:Options){
 return {
  async aiUsage(tokens:Tokens,language:Language,signal?:AbortSignal){return quotaSchema.parse((await http.get('ai/usage/',{...options(language,tokens.access),signal})).data);},
  async aiConversations(tokens:Tokens,language:Language,page:number,signal?:AbortSignal){return conversationPageSchema.parse((await http.get('ai/conversations/',{...options(language,tokens.access),params:{page},signal})).data);},
  async aiConversation(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){const row=conversationDetailSchema.parse((await http.get(`ai/conversations/${id}/`,{...options(language,tokens.access),signal})).data);if(row.id!==id)throw Error('assistant scope');return row;},
  async createAiConversation(tokens:Tokens,language:Language,title:string){return conversationSchema.parse((await http.post('ai/conversations/',{title,subject:'general'},options(language,tokens.access))).data);},
  /** Queued generation (backend "ai" queue): 202 then polling every 2 s up to 90 s; a 201 answer is used as is. */
  async askAi(tokens:Tokens,language:Language,id:string,question:string,wait:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
   const response=await http.post(`ai/conversations/${id}/ask/`,{...askSchema.parse({question}),async:true},{...options(language,tokens.access),timeout:30000});
   if(response.status!==202)return askResultSchema.parse(response.data);
   const pending=z.object({message:z.object({id:z.uuid()})}).parse(response.data).message.id;
   const started=Date.now();
   while(Date.now()-started<90000){
    await wait(2000);
    const state=pollSchema.parse((await http.get(`ai/conversations/${id}/messages/${pending}/`,{...options(language,tokens.access),timeout:15000})).data);
    if(state.status==='pending')continue;
    if(state.message)return askResultSchema.parse({message:state.message,quota:state.quota});
    const status=state.blocked?422:503;
    throw new AxiosError(state.detail||'failed',String(status),undefined,undefined,{status,statusText:'',headers:{},config:{headers:new AxiosHeaders()},data:{detail:state.detail,blocked:state.blocked}});
   }
   throw new AxiosError('timeout','ECONNABORTED');
  },
 };
}
