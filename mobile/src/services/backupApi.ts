import type {AxiosInstance} from 'axios';
import {z} from 'zod';
import type {Language} from '../i18n/messages';
import {backupOverviewSchema,backupPolicyInputSchema,backupRunSchema,type BackupPolicyInput} from '../features/backup/contracts';

type Tokens={access:string};
type Options=(language:Language,access?:string)=>{headers:Record<string,string>};

export function createBackupEndpoints(http:AxiosInstance,options:Options){
 return {
  async backupOverview(tokens:Tokens,language:Language,signal?:AbortSignal){return backupOverviewSchema.parse((await http.get('organizations/me/backup/',{...options(language,tokens.access),signal})).data);},
  async saveBackupPolicy(tokens:Tokens,language:Language,input:BackupPolicyInput){return backupOverviewSchema.parse((await http.patch('organizations/me/backup/',backupPolicyInputSchema.parse(input),options(language,tokens.access))).data);},
  async runBackup(tokens:Tokens,language:Language){return backupRunSchema.extend({id:z.uuid()}).parse((await http.post('organizations/me/backup/run/',{},options(language,tokens.access))).data);},
 };
}
