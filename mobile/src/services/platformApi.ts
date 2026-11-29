import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {aiOperationsSchema,auditPageSchema,catalogSchema,couponPageSchema,financeSummarySchema,healthSchema,invoicePageSchema,paymentInputSchema,teamMessagePageSchema,teamMessageSchema,teamReplySchema,teamTicketPageSchema,teamTicketSchema,type PaymentInput,type TeamReply,discountOverviewSchema,passwordResetSchema,platformDashboardSchema,platformOrganizationPageSchema,platformOrganizationSchema,platformStaffSchema,platformSubscriptionPageSchema,platformUserPageSchema,platformUserSchema,segmentOverviewSchema,statusActions,type PasswordReset} from '../features/platform/contracts';
import {uploadAttachment} from './supportApi';
import type {PickedFile} from '../features/support/attachments';
import {activationSchema,backupListSchema,integrationListSchema,operationListSchema} from '../features/platform/monitorContracts';
import {platformFlagPageSchema,platformAnnouncementPageSchema,platformMaintenancePageSchema} from '../features/platform/contracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};
const uuid=(value:string)=>z.uuid().parse(value);

/** Backoffice endpoints (platform/*): the API checks the platform role on every call. */
export function createPlatformEndpoints(http:AxiosInstance,options:Options){
 const get=async<T extends z.ZodTypeAny>(schema:T,path:string,tokens:Tokens,language:Language,params?:Record<string,unknown>,signal?:AbortSignal):Promise<z.infer<T>>=>schema.parse((await http.get(path,{...options(language,tokens.access),params,signal})).data);
 return {
  async platformMe(tokens:Tokens,language:Language){return get(platformStaffSchema,'platform/me/',tokens,language);},
  async platformDashboard(tokens:Tokens,language:Language,signal?:AbortSignal){return get(platformDashboardSchema,'platform/dashboard/',tokens,language,undefined,signal);},
  async platformSettings(tokens:Tokens,language:Language,signal?:AbortSignal){
   const all=async<T>(fetch:(page:number)=>Promise<{results:T[];next?:string|null}>)=>{const rows:T[]=[];let page=1;let next=true;while(next){const data=await fetch(page);rows.push(...data.results);next=!!data.next;page++;}return rows;};
   const [flags,announcements,maintenance]=await Promise.all([all(page=>get(platformFlagPageSchema,'platform/feature-flags/',tokens,language,{page,page_size:100},signal)),all(page=>get(platformAnnouncementPageSchema,'platform/announcements/',tokens,language,{page,page_size:100},signal)),all(page=>get(platformMaintenancePageSchema,'platform/maintenance/',tokens,language,{page,page_size:100},signal))]);return {flags,announcements,maintenance};
  },
  async savePlatformSetting(tokens:Tokens,language:Language,kind:'feature-flags'|'announcements'|'maintenance',payload:Record<string,unknown>,id?:string){const path=`platform/${kind}/${id?`${uuid(id)}/`:''}`;if(id)await http.patch(path,payload,options(language,tokens.access));else await http.post(path,payload,options(language,tokens.access));},
  async platformSubscriptions(tokens:Tokens,language:Language,query:{page:number;search:string;status:string},signal?:AbortSignal){return get(platformSubscriptionPageSchema,'platform/subscriptions/',tokens,language,{page:query.page,...(query.search?{search:query.search.slice(0,120)}:{}),...(query.status?{status:query.status}:{})},signal);},
  async platformOrganizations(tokens:Tokens,language:Language,query:{page:number;search:string;status:string},signal?:AbortSignal){
   return get(platformOrganizationPageSchema,'platform/organizations/',tokens,language,{page:query.page,...(query.search?{search:query.search.slice(0,120)}:{}),...(query.status?{status:query.status}:{})},signal);
  },
  async platformOrganization(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){return get(platformOrganizationSchema,`platform/organizations/${uuid(id)}/`,tokens,language,undefined,signal);},
  async platformOrganizationSegments(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){return get(segmentOverviewSchema,`platform/organizations/${uuid(id)}/segments/`,tokens,language,undefined,signal);},
  async platformOrganizationDiscounts(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){return get(discountOverviewSchema,`platform/organizations/${uuid(id)}/discounts/`,tokens,language,undefined,signal);},
  async platformRevokeDiscount(tokens:Tokens,language:Language,id:string,discount:string){return discountOverviewSchema.parse((await http.post(`platform/organizations/${uuid(id)}/discounts/${uuid(discount)}/revoke/`,{},options(language,tokens.access))).data);},
  async platformOrganizationStatus(tokens:Tokens,language:Language,id:string,status:keyof typeof statusActions,reason:string){
   await http.post(`platform/organizations/${uuid(id)}/${statusActions[status]}/`,{reason:reason.trim().slice(0,1000)},options(language,tokens.access));
  },
  async platformUsers(tokens:Tokens,language:Language,query:{page:number;search:string;organization?:string},signal?:AbortSignal){
   return get(platformUserPageSchema,'platform/users/',tokens,language,{page:query.page,...(query.search?{search:query.search.slice(0,120)}:{}),...(query.organization?{organization:uuid(query.organization)}:{})},signal);
  },
  async platformUser(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){return get(platformUserSchema,`platform/users/${uuid(id)}/`,tokens,language,undefined,signal);},
  async platformUpdateUser(tokens:Tokens,language:Language,id:string,body:Record<string,unknown>){return platformUserSchema.parse((await http.patch(`platform/users/${uuid(id)}/`,body,options(language,tokens.access))).data);},
  async platformSetPassword(tokens:Tokens,language:Language,id:string,input:PasswordReset){return platformUserSchema.parse((await http.post(`platform/users/${uuid(id)}/set-password/`,passwordResetSchema.parse(input),options(language,tokens.access))).data);},
  async platformTickets(tokens:Tokens,language:Language,query:{page:number;status:string;search:string;priority?:string;unassigned?:string;mine?:string},signal?:AbortSignal){
   return get(teamTicketPageSchema,'platform/support/tickets/',tokens,language,{page:query.page,...(query.status?{status:query.status}:{}),...(query.search?{search:query.search.slice(0,120)}:{}),...(query.priority?{priority:query.priority}:{}),...(query.unassigned?{unassigned:query.unassigned}:{}),...(query.mine?{mine:query.mine}:{})},signal);
  },
  async platformTicket(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){return get(teamTicketSchema,`platform/support/tickets/${uuid(id)}/`,tokens,language,undefined,signal);},
  async platformTicketMessages(tokens:Tokens,language:Language,id:string,page:number,signal?:AbortSignal){return get(teamMessagePageSchema,`platform/support/tickets/${uuid(id)}/messages/`,tokens,language,{page},signal);},
  async platformReplyTicket(tokens:Tokens,language:Language,id:string,input:TeamReply){return z.object({ticket:teamTicketSchema,message:teamMessageSchema}).parse((await http.post(`platform/support/tickets/${uuid(id)}/messages/`,teamReplySchema.parse(input),options(language,tokens.access))).data);},
  async platformUploadTicketAttachment(tokens:Tokens,language:Language,id:string,messageId:string,file:PickedFile,expected_version:number,request_key:string){return uploadAttachment(http,`platform/support/tickets/${uuid(id)}/messages/${uuid(messageId)}/attachments/`,options(language,tokens.access),file,expected_version,request_key,teamTicketSchema);},
  platformTicketAttachmentRequest(tokens:Tokens,language:Language,id:string,attachmentId:string){return {url:http.getUri({url:`platform/support/tickets/${uuid(id)}/attachments/${uuid(attachmentId)}/download/`}),headers:options(language,tokens.access).headers};},
  async platformTicketStatus(tokens:Tokens,language:Language,id:string,status:string,expected_version:number){return teamTicketSchema.parse((await http.post(`platform/support/tickets/${uuid(id)}/transition/`,{status,expected_version},options(language,tokens.access))).data);},
  async platformAssignTicket(tokens:Tokens,language:Language,id:string,assignee_id:string|null,expected_version:number){return teamTicketSchema.parse((await http.patch(`platform/support/tickets/${uuid(id)}/`,{assignee_id,expected_version},options(language,tokens.access))).data);},
  async platformFinance(tokens:Tokens,language:Language,signal?:AbortSignal,query?:{status:string;search:string;date_from:string;date_to:string}){return get(financeSummarySchema,'platform/finance/dashboard/',tokens,language,query?Object.fromEntries(Object.entries(query).filter(([,value])=>value)):undefined,signal);},
  async platformInvoices(tokens:Tokens,language:Language,query:{page:number;status:string;search:string;date_from?:string;date_to?:string},signal?:AbortSignal){
   return get(invoicePageSchema,'platform/invoices/',tokens,language,{page:query.page,...(query.status?{status:query.status}:{}),...(query.search?{search:query.search.slice(0,120)}:{}),...(query.date_from?{date_from:query.date_from}:{}),...(query.date_to?{date_to:query.date_to}:{})},signal);
  },
  async platformRecordPayment(tokens:Tokens,language:Language,id:string,input:PaymentInput){await http.post(`platform/invoices/${uuid(id)}/record-payment/`,paymentInputSchema.parse(input),options(language,tokens.access));},
  async platformCoupons(tokens:Tokens,language:Language,signal?:AbortSignal,query?:{page:number;search:string;status:string;kind:string}){return get(couponPageSchema,'platform/coupons/',tokens,language,{page_size:25,...(query?{page:query.page,...(query.search?{search:query.search}:{}),...(query.status?{is_active:query.status}:{}),...(query.kind?{kind:query.kind}:{})}:{})},signal);},
  async platformCatalog(tokens:Tokens,language:Language,signal?:AbortSignal){return get(catalogSchema,'platform/segment-catalog/',tokens,language,undefined,signal);},
  async platformAudit(tokens:Tokens,language:Language,page:number,signal?:AbortSignal){return get(auditPageSchema,'platform/audit-logs/',tokens,language,{page},signal);},
  async platformHealth(tokens:Tokens,language:Language,signal?:AbortSignal){return get(healthSchema,'platform/operations/health/',tokens,language,undefined,signal);},
  async platformIntegrations(tokens:Tokens,language:Language,signal?:AbortSignal){return get(integrationListSchema,'platform/integrations/',tokens,language,undefined,signal);},
  async platformIntegrationOperations(tokens:Tokens,language:Language,status:string,signal?:AbortSignal){return get(operationListSchema,'platform/integrations/operations/',tokens,language,status?{status}:undefined,signal);},
  async platformActivation(tokens:Tokens,language:Language,signal?:AbortSignal){return get(activationSchema,'platform/activation/',tokens,language,{days:90},signal);},
  async platformBackups(tokens:Tokens,language:Language,signal?:AbortSignal){return get(backupListSchema,'platform/backups/',tokens,language,undefined,signal);},
  async platformAiOperations(tokens:Tokens,language:Language,signal?:AbortSignal){return get(aiOperationsSchema,'platform/ai/operations/',tokens,language,undefined,signal);},
  async platformUserAction(tokens:Tokens,language:Language,id:string,action:'block'|'activate'|'revoke-sessions'){await http.post(`platform/users/${uuid(id)}/${action}/`,{},options(language,tokens.access));},
 };
}
