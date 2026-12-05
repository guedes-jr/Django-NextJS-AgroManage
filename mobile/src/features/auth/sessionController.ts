import type {CardRegistration} from '../billing/savedCardContracts';
import type {PushRegistration} from '../notifications/pushContracts';
import type {MilkClosingAction} from '../milk/closingContracts';
import type {DairySaleCommand} from '../cattle/dairySales';
import {MAX_DETAILS,MAX_PAGES,STOCK_SCOPE,answerFromBundle,bundleFor,bundleKey,buildBundle,datasetsFor,inventoryBundleFor,manifestKey,type Bundle,type DatasetId,type DatasetState,type FarmManifest,type Row} from '../offline/farmDownload';
import type {OrganizationContactDraft} from '../workspace/contracts';
import type {UserContact} from './contactContracts';
import type { SemenSaleCommand } from '../swine/semenSales';
import type {BillingCycle,SegmentSelection} from '../onboarding/contracts';
import type { PlatformSession } from '../platform/contracts';
import { canReadSwineSales } from '../swine/sales';
import { canReadSwineLabor, canWriteSwineLabor, type LaborCommand, type LaborQuery } from '../swine/labor';
import type { HerdQuery, ReportQuery } from '../veterinary/consultation';
import type { VetClientCommand, VetSettlementCommand } from '../veterinary/contracts';
import type { SwineTransitionInput, SwineTransitionKind } from '../swine/transitions';
import { isAxiosError } from 'axios';
import {canWriteTankRecord,tankWriteCommandSchema,type TankWriteCommand} from '../milk/tankWriteContracts';
import {canManageTank,tankCommandSchema,type TankCommand} from '../milk/tankFormContracts';
import type {TankQualityQuery} from '../milk/tankQualityContracts';
import type {TankMovementQuery} from '../milk/tankMovementContracts';
import type {TankQuery} from '../milk/tankContracts';
import {canReadCattleCosts,type CostQuery} from '../cattle/costContracts';
import type {MilkTrendQuery} from '../cattle/milkTrendContracts';
import type {LoadedCsv} from '../cattle/csvFile';
import {importReviewSchema,importInputKey,validateImportReview,type ImportReview} from '../cattle/importConfirmationContracts';
import {importPreviewInputSchema,type ImportPreviewInput} from '../cattle/importPreviewContracts';
import {protocolTemplateInputSchema,protocolTemplateReviewSchema,protocolTemplateKey,validateProtocolTemplate,type ProtocolTemplateInput,type ProtocolTemplateReview} from '../cattle/protocolTemplateContracts';
import {protocolSemenInputSchema,protocolSemenReviewSchema,protocolSemenKey,validateProtocolSemen,type ProtocolSemenInput,type ProtocolSemenReview} from '../cattle/protocolSemenContracts';
import {protocolExecutionInputSchema,protocolExecutionReviewSchema,protocolExecutionKey,validateProtocolExecution,type ProtocolExecutionScope,type ProtocolExecutionInput,type ProtocolExecutionReview} from '../cattle/protocolExecutionContracts';
import {protocolStartInputSchema,protocolStartReviewSchema,protocolStartKey,validateProtocolStart,type ProtocolStartInput,type ProtocolStartReview} from '../cattle/protocolStartContracts';
import type {ProtocolQuery} from '../cattle/protocolContracts';
import {classificationInputSchema,classificationReviewSchema,classificationKey,validateClassificationReview,type ClassificationInput,type ClassificationReview} from '../cattle/classificationContracts';
import {canWriteOccurrence,occurrenceInputSchema,occurrenceResolutionInputSchema,type OccurrenceInput,type OccurrenceResolutionInput} from '../cattle/occurrenceContracts';
import type {CattleOperationQuery} from '../cattle/operationContracts';
import {transferInputSchema,transferReviewSchema,transferKey,validateTransferReview,type TransferInput as GrazingTransferInput,type TransferReview as GrazingTransferReview} from '../cattle/grazingTransferContracts';
import {collectiveMedicationReviewSchema,type CollectiveMedicationReview} from '../cattle/collectiveMedicationConfirmationContracts';
import {collectiveMedicationEditInputSchema,collectiveMedicationCancelInputSchema,type CollectiveMedicationEditInput,type CollectiveMedicationCancelInput,collectiveMedicationInputSchema,type CollectiveMedicationInput} from '../cattle/collectiveMedicationContracts';
import {sanitaryReviewSchema,type SanitaryReview} from '../cattle/sanitaryConfirmationContracts';
import {sanitaryEditInputSchema,sanitaryCancelInputSchema,type SanitaryEditInput,type SanitaryCancelInput,sanitaryInputSchema,type SanitaryInput} from '../cattle/sanitaryContracts';
import {followUpInputSchema,type FollowUpInput} from '../cattle/followUpContracts';
import {castrationReviewSchema,type CastrationReview} from '../cattle/castrationConfirmationContracts';
import {castrationInputSchema,castrationEditInputSchema,castrationCancelInputSchema,type CastrationInput,type CastrationEditInput,type CastrationCancelInput} from '../cattle/castrationContracts';
import {weighingReviewSchema,type WeighingReview} from '../cattle/weighingConfirmationContracts';
import {weighingInputSchema,weighingEditInputSchema,weighingCancelInputSchema,type WeighingInput,type WeighingEditInput,type WeighingCancelInput} from '../cattle/weighingContracts';
import {canReadManagements,type ManagementQuery} from '../cattle/managementContracts';
import {pastureCommandSchema,type PastureCommand} from '../cattle/pastureFormContracts';
import {exitInputSchema,exitReviewSchema,exitKey,validateExitReview,type ExitInput,type ExitReview} from '../cattle/grazingExitContracts';
import {canEnterPasture,entryInputSchema,entryReviewSchema,entryKey,validateEntryReview,type EntryScope,type EntryInput,type EntryReview} from '../cattle/grazingEntryContracts';
import {TankContextChanged,CattleImportChanged,ProtocolTemplateChanged,ProtocolSemenChanged,ProtocolExecutionChanged,ProtocolStartChanged,ClassificationChanged,CattleOccurrenceChanged,GrazingTransferChanged,CollectiveMedicationReviewChanged,SanitaryReviewChanged,GrazingEntryChanged,GrazingExitChanged,PastureContextChanged,WeighingContextChanged,WeighingReviewChanged,CastrationReviewChanged} from '../../services/authApi';
import type {GrazingQuery} from '../cattle/grazingContracts';
import type {PastureQuery} from '../cattle/pastureContracts';
import {birthInputSchema,birthKey,birthReviewSchema,validateBirthReview,type BirthInput,type BirthReview} from '../cattle/birthContracts';
import {matingInputSchema,matingKey,matingReviewSchema,validateMatingReview,type MatingInput,type MatingReview} from '../cattle/matingContracts';
import {diagnosisInputSchema,matchesDiagnosis,type DiagnosisInput} from '../cattle/diagnosisContracts';
import type {ReproductionQuery} from '../cattle/reproductionContracts';
import {canApplyMedication,medicationInputSchema,medicationKey,medicationReviewSchema,validateMedicationReview,type MedicationInput,type MedicationReview} from '../clinic/medicationContracts';
import {healthInputSchema,type HealthInput} from '../clinic/healthContracts';
import {vaccinationInputSchema,vaccinationKey,vaccinationReviewSchema,validateVaccinationReview,type VaccinationQuery,type VaccinationInput,type VaccinationReview} from '../clinic/vaccinationContracts';
import {canReadClinic,canWriteClinic,clinicQuerySchema,type ClinicQuery} from '../clinic/contracts';
import {clinicAnimalsFromBundles} from '../clinic/offlineAnimals';
import {canUseVeterinary,vetAnimalListSchema} from '../veterinary/contracts';
import {offlineLookup,type VetLookup} from '../veterinary/launchContracts';
import {canReadNotifications,preferenceFields,preferencesPatch,type NotificationQuery,type PreferenceValues,type Preferences,type TelegramConnectionAction} from '../notifications/contracts';
import {canReadDailyFeeding,canWriteDailyFeeding,feedingCommandSchema,feedingBatchPage,type FeedingQuery,type FeedingCommand} from '../feeding/contracts';
import {formulaInputSchema,productionInputSchema,sameProduction,type FormulaInput,type Formula,type ProductionInput,type FeedPreview} from '../feed/contracts';
import {launchInputSchema,sameLaunch,type LaunchInput,type LaunchPreview} from '../inventory/launchContracts';
import {stockCountSchema,type MovementQuery,type StockCountInput} from '../inventory/movementContracts';
import {inventoryCommandSchema,type InventoryCommand} from '../inventory/formContracts';
import {canReadInventory,canWriteInventory,type InventoryQuery} from '../inventory/contracts';
import {batchInputSchema,canEditBatch,canTransfer,transferInput,matchesPreview,type BatchInput,type TransferInput,type TransferPreview} from '../cattle/batchContracts';
import { milkCommandSchema,milkValuesSchema,isPeriodMilkTotal,type MilkCommand,type MilkValues,type MilkQuery } from '../milk/contracts';
import { canReadDairyFeeding,canWriteDairyFeeding,dairyFeedingCatalogQuerySchema,dairyFeedingCancellationSchema,dairyFeedingCommandSchema,type DairyFeedingCatalogQuery,type DairyFeedHistoryFilters,type DairyFeedingWrite } from '../milk/dairyFeedingContracts';
import { organizationDay } from '../workspace/contracts';
import { canOpenModule, canLoadFinancialHome } from '../home/contracts';
import { canWriteSwine, matchesSwineBirth, matchesSwineDiagnosis, swineBirthInputSchema, swineBatchWeightCommandSchema, swineDiagnosisInputSchema, swineMatingCommandSchema, type SwineBatchWeightCommand, type SwineBirthInput, type SwineDiagnosisInput, type SwineMatingCommand, type SwinePhase } from '../swine/contracts';
import { canReadCattle, canCreateCattle, canEditCattle, canWeighCattle, canSeeCattleValues, animalInputSchema, weightInputSchema, type AnimalInput, type WeightInput, type CattleQuery, type CattleKind, type Production } from '../cattle/contracts';
import { canSearch, type SearchQuery } from '../workspace/contracts';
import { canReadAgenda, agendaQuerySchema, taskWriteAccess, taskInputSchema, type TaskInput, type AgendaQuery, type AgendaEvent, shiftDay } from '../agenda/contracts';
import type { Language } from '../../i18n/messages';
import { canManageMembers, canReadTeam } from '../team/contracts';
import { canEditOrganization, canReadOrganization, type OrganizationUpdate, type PaymentMethod } from '../organization/contracts';
import type { PlanUpgradePreview } from '../billing/planUsageContracts';
import { canReadReport, canWriteDairyCosts, type ReportKind, type DairyReportTab, type DairyReportQuery, type DairyCosts } from '../reports/contracts';
import { canReadCattleSales, canSellCattle, type CattleSaleInput } from '../cattle/saleContracts';
import { canUseAssistant } from '../assistant/contracts';
import { canUseSupport, type OpenTicketInput, type ReplyInput, type TicketQuery } from '../support/contracts';
import { canReadStructures, type StructureQuery } from '../structures/contracts';
import type { InspectionInput } from '../qr/contracts';
import type { BackupPolicyInput } from '../backup/contracts';
import { canReadCrops, canWriteCrops, cropOperationSchema, operationPayload, type CropActivityKind, type CropOperationInput, type PlantationInput, type PlantationQuery } from '../crops/contracts';
import { activePayment, canReadFinance, canReverse, canSettle, canWriteFinance, transactionInputSchema, FinanceChanged, type ReversalInput, type SettlementInput, type TransactionInput, type TransactionQuery } from '../finance/contracts';
import { AuthFailure, MilkPeriodReadOnly, authError, MatingContextChanged, DiagnosisContextChanged, BirthContextChanged, SwineDiagnosisContextChanged, SwineBirthContextChanged, type AuthApi } from '../../services/authApi';
import { credentialsSchema, type Tokens, type Session } from './contracts';
import type {PickedFile} from '../support/attachments';
import type { QueuedCommand } from '../offline/commandContracts';
import { AGENDA_WINDOW_DAYS, AGENDA_WINDOW_KEY, AGENDA_WINDOW_PAGES, agendaFromWindow, offlineAllowed, snapshotKey, type AgendaWindow, type LocalCache } from '../offline/contracts';
import { draftScope } from '../drafts/contracts';

export interface TokenVault {
  read(): Promise<Tokens | null>;
  save(tokens: Tokens): Promise<void>;
  clear(): Promise<void>;
}
export type SessionState =
  | { status: 'restoring' }
  | { status: 'signedOut' }
  // `offline`: opened without the server from the last session it confirmed (read-only, saved results).
  | { status: 'signedIn'; session: Session; offline?: { confirmedAt: number } }
  // Platform team (backoffice): no organization; only platform/* endpoints.
  | { status: 'platform'; session: PlatformSession }
  | { status: 'unavailable'; error: AuthFailure };
type Resolved = { kind: 'organization'; session: Session } | { kind: 'platform'; session: PlatformSession };

export class SessionController {
  private state: SessionState = { status: 'restoring' };
  private tokens: Tokens | null = null;
  private pushToken: string | null = null;
  private epoch = 0;
  private listeners = new Set<() => void>();
  private restoreTask: Promise<void> | null = null;
  private signingIn = false;
  private mustClear = false;
  private writes: Promise<void> = Promise.resolve();
  private readonly initialLanguage: Language;
  constructor(private api: AuthApi, private vault: TokenVault, private language: Language, private local?: LocalCache) { this.initialLanguage = language; }
  isOffline(){return this.state.status==='signedIn'&&!!this.state.offline;}
  /** Queued routine (features/offline/commandOutbox.ts). The session must still be the one that queued it; the
   * server rechecks permission, tenant and rules, and the Idempotency-Key makes a resend return the first answer. */
  sendCommand(command:QueuedCommand,expected?:{userId:string;organizationId:string}){
    return this.workspaceRead(async tokens=>{
      const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch||
        (expected&&(this.state.session.user.id!==expected.userId||this.state.session.organization.id!==expected.organizationId)))throw new AuthFailure('expired');};
      current();
      const result=await this.api.sendCommand(tokens,this.language,command);current();return result;
    });
  }
  /** The signal dropped while the app was open: continue offline (queue, saved reads) inside the offline window. */
  async goOffline(){
    if(this.state.status!=='signedIn'||this.state.offline||!this.local)return false;
    const epoch=this.epoch;const cached=await this.local.readSession().catch(()=>null);
    if(!cached||!offlineAllowed(cached.confirmedAt,Date.now())||epoch!==this.epoch||this.state.status!=='signedIn'||this.state.offline)return false;
    this.api.setOffline?.(true);
    this.set({status:'signedIn',session:this.state.session,offline:{confirmedAt:cached.confirmedAt}});
    return true;
  }
  getSnapshot = () => this.state;
  async dashboard(period: string, signal?: AbortSignal) {
    if (!this.tokens || this.state.status !== 'signedIn') throw new AuthFailure('expired');
    if (!canLoadFinancialHome(this.state.session.user.access)) throw new AuthFailure('unsupported');
    const epoch = this.epoch;
    try {
      const result = await this.api.dashboard(this.tokens, this.language, period, signal);
      if (epoch !== this.epoch) throw new AuthFailure('expired');
      return result;
    } catch (error) {
      if (authError(error).key === 'expired' && epoch === this.epoch) await this.signOut();
      throw error;
    }
  }
  private async agendaRequest<T>(request: (tokens: Tokens) => Promise<T>, cache?: [string, unknown[]]) {
    if (!this.tokens || this.state.status !== 'signedIn') throw new AuthFailure('expired');
    if (!canReadAgenda(this.state.session.user)) throw new AuthFailure('unsupported');
    const scope = cache && this.snapshotScope(); const key = cache && snapshotKey(cache[0], cache[1]);
    if (this.state.offline) {
      if (scope && key) { const hit = await this.local!.readSnapshot(scope, key).catch(() => null); if (hit) return hit.data as T; }
      if (scope && cache?.[0] === 'agenda') {
        const saved = await this.local!.readSnapshot(scope, AGENDA_WINDOW_KEY).catch(() => null);
        const page = saved && agendaFromWindow(saved.data as AgendaWindow, agendaQuerySchema.parse(cache[1][0]));
        if (page) return page as T;
      }
      throw new AuthFailure('offline');
    }
    const epoch = this.epoch;
    try {
      const result = await request(this.tokens);
      if (epoch !== this.epoch) throw new AuthFailure('expired');
      if (scope && key) void this.local!.saveSnapshot(scope, key, result).catch(() => {});
      return result;
    } catch (error) {
      if (authError(error).key === 'expired' && epoch === this.epoch) await this.signOut();
      throw error;
    }
  }
  agenda(query: AgendaQuery, signal?: AbortSignal) {
    return this.agendaRequest(tokens => this.api.agenda(tokens,this.language,agendaQuerySchema.parse(query),signal),['agenda',[query]]);
  }
  agendaTask(id:string, signal?:AbortSignal) {
    return this.agendaRequest(tokens => this.api.agendaTask(tokens,this.language,id,signal));
  }
  agendaOptions(signal?:AbortSignal) {
    return this.agendaRequest(tokens=>this.api.agendaOptions(tokens,this.language,signal),['agendaOptions',[]]);
  }
  private taskSaving=false;
  async saveAgendaTask(payload:TaskInput|{status:string},id?:string,context?:{farm:string|null;taskFarm?:string|null;assertCurrent:()=>void},key?:string) {
    if(this.taskSaving) throw new AuthFailure('unsupported');
    this.taskSaving=true;
    try {
      return await this.agendaRequest(async tokens=>{
        context?.assertCurrent();
        const epoch=this.epoch;
        const options=await this.api.agendaOptions(tokens,this.language);
        if(epoch!==this.epoch)throw new AuthFailure('expired');
        if(this.state.status!=='signedIn'||options.read_only||options.user_id!==this.state.session.user.id) throw new AuthFailure('unsupported');
        const task=id?await this.api.agendaTask(tokens,this.language,id):undefined;
        if(epoch!==this.epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');
        context?.assertCurrent();
        if(task&&context&&task.farm!==context.taskFarm)throw new AuthFailure('unsupported');
        if('title' in payload&&((task&&payload.farm!==undefined&&payload.farm!==task.farm)||(!task&&context&&(payload.farm??null)!==context.farm)))throw new AuthFailure('unsupported');
        const access=taskWriteAccess(this.state.session.user,task);
        if(access==='none'||(access==='status'&&'title' in payload))throw new AuthFailure('unsupported');
        if(!id&&!('title' in payload))throw new AuthFailure('unsupported');
        if('title' in payload)taskInputSchema.parse(payload);
        context?.assertCurrent();
        const receipt=await this.api.saveAgendaTask(tokens,this.language,payload,id,options.user_id,id?undefined:key);
        if(task&&receipt.farm!==task.farm)throw new Error('invalid task farm confirmation');
        return receipt;
      });
    } finally {this.taskSaving=false;}
  }
  /** Scope of saved results: API environment, user and organization of the current session. */
  private snapshotScope(){return this.local&&this.state.status==='signedIn'?draftScope(this.local.namespace,this.state.session.user.id,this.state.session.organization.id):null;}
  /**
   * `cache` marks an allowlisted read (offline policy): online its result is saved on the device; offline
   * the saved result is returned, after the same permission guard of the caller.
   */
  private async workspaceRead<T>(request:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]) {
    if(!this.tokens||this.state.status!=='signedIn')throw new AuthFailure('expired');
    if(this.state.session.user.force_password_change)throw new AuthFailure('unsupported');
    const scope=cache&&this.snapshotScope();const key=cache&&snapshotKey(cache[0],cache[1]);
    if(this.state.offline){
     if(scope&&key){const hit=await this.local!.readSnapshot(scope,key).catch(()=>null);if(hit)return hit.data as T;}
     // Farm download (section 10): lists and records answered from the downloaded bundles.
     if(scope&&cache){const answer=await this.fromFarmBundle(scope,cache[0],cache[1]);if(answer!=null)return answer as T;}
     throw new AuthFailure('offline');
    }
    const epoch=this.epoch;
    try{const result=await request(this.tokens);if(epoch!==this.epoch)throw new AuthFailure('expired');if(scope&&key)void this.local!.saveSnapshot(scope,key,result).catch(()=>{});return result;}
    catch(error){
      if(authError(error).key==='expired'&&epoch===this.epoch)await this.signOut();
      // 402: subscription suspended for non-payment; reload access so the app shows the payment screen.
      else if(isAxiosError(error)&&error.response?.status===402&&epoch===this.epoch)void this.refreshAccess();
      throw error;
    }
  }
  private async fromFarmBundle(scope:string,name:string,args:unknown[]){
    const herd=bundleFor(name,args);const stock=herd?null:inventoryBundleFor(name,args);
    const read=herd??stock;if(!read)return null;
    const hit=await this.local!.readSnapshot(scope,bundleKey(herd?herd.farm:STOCK_SCOPE,read.dataset)).catch(()=>null);
    return hit?answerFromBundle(hit.data as Bundle,read,args):null;
  }
  /** Datasets this user may download (herd by contracted production and stock), same guards as the screens. */
  farmDownloadDatasets(){
    if(this.state.status!=='signedIn')return [];
    const user=this.state.session.user;
    const productions=(['dairy','beef'] as const).filter(production=>canReadCattle(user)&&canOpenModule(user.access,production));
    return datasetsFor([...productions],canReadInventory(user));
  }
  async farmDownloadManifest(farm:string):Promise<FarmManifest|null>{
    const scope=this.snapshotScope();if(!scope)return null;
    const hit=await this.local!.readSnapshot(scope,manifestKey(farm)).catch(()=>null);
    return hit?hit.data as FarmManifest:null;
  }
  /** Downloads each dataset completely before replacing its bundle: an interruption keeps the previous copy. */
  async downloadFarm(farm:{id:string;name:string},onProgress?:(done:number,total:number)=>void):Promise<FarmManifest>{
    if(this.state.status!=='signedIn'||!this.tokens)throw new AuthFailure('expired');
    if(this.state.offline)throw new AuthFailure('offline');
    const scope=this.snapshotScope();if(!scope)throw new AuthFailure('unsupported');
    const epoch=this.epoch;const datasets=this.farmDownloadDatasets();const previous=await this.farmDownloadManifest(farm.id);
    const states:DatasetState[]=[];const startedAt=Date.now();
    for(const [index,dataset] of datasets.entries()){
      try{
        const bundle=await this.fetchDataset(dataset,farm.id,epoch);
        if(epoch!==this.epoch)throw new AuthFailure('expired');
        await this.local!.saveSnapshot(scope,bundleKey(dataset.startsWith('stock')?STOCK_SCOPE:farm.id,dataset),bundle);
        states.push({dataset,updatedAt:bundle.updatedAt,count:bundle.rows.length,truncated:bundle.truncated,failed:false});
      }catch(error){
        if(epoch!==this.epoch)throw error;
        const old=previous?.datasets.find(item=>item.dataset===dataset);
        states.push({dataset,updatedAt:old?.updatedAt??null,count:old?.count??0,truncated:old?.truncated??false,failed:true});
      }
      onProgress?.(index+1,datasets.length);
    }
    const manifest:FarmManifest={farm:farm.id,farmName:farm.name,startedAt,finishedAt:Date.now(),datasets:states};
    if(epoch===this.epoch)await this.local!.saveSnapshot(scope,manifestKey(farm.id),manifest);
    return manifest;
  }
  async removeFarmDownload(farm:string){
    const scope=this.snapshotScope();if(!scope)return;
    await this.local!.deletePrefix(scope,`farmBundle:${farm}:`);
    await this.local!.deletePrefix(scope,`farmBundle:${STOCK_SCOPE}:`);
    await this.local!.deletePrefix(scope,manifestKey(farm));
  }
  private async fetchDataset(dataset:DatasetId,farm:string,epoch:number):Promise<Bundle>{
    const tokens=this.tokens!;const now=Date.now();
    if(dataset==='stock:summary')return buildBundle(dataset,STOCK_SCOPE,[],{},false,now,await this.api.inventorySummary(tokens,this.language));
    const rows:Row[]=[];let truncated=false;
    const [area,first,second]=dataset.split(':') as [string,string,string];
    for(let page=1;page<=MAX_PAGES;page+=1){
      if(epoch!==this.epoch)throw new AuthFailure('expired');
      const data=area==='herd'
        ?await this.api.cattleList(tokens,this.language,{production:first as Production,kind:second as CattleKind,farm,search:'',status:'active',page})
        :await this.api.inventoryPage(tokens,this.language,{kind:first as 'items'|'alerts',search:'',status:'all',category:'',page});
      rows.push(...(data.results as Row[]));
      if(!data.next)break;
      if(page===MAX_PAGES)truncated=true;
    }
    const details:Record<string,unknown>={};
    if(dataset!=='stock:alerts')for(const row of rows.slice(0,MAX_DETAILS)){
      if(epoch!==this.epoch)throw new AuthFailure('expired');
      if(typeof row.id!=='string')continue;
      details[row.id]=area==='herd'
        ?await this.api.cattleDetail(tokens,this.language,second as CattleKind,row.id,first as Production,farm)
        :await this.api.inventoryDetail(tokens,this.language,'items',row.id);
    }
    return buildBundle(dataset,area==='herd'?farm:STOCK_SCOPE,rows,details,truncated||rows.length>MAX_DETAILS,now);
  }
  /** Backoffice requests: active platform session only; an expired token signs out. Writes are checked by role server-side. */
  private async platformRead<T>(request:(tokens:Tokens)=>Promise<T>){
    if(!this.tokens||this.state.status!=='platform')throw new AuthFailure('expired');
    if(this.state.session.user.force_password_change)throw new AuthFailure('unsupported');
    const epoch=this.epoch;
    try{const result=await request(this.tokens);if(epoch!==this.epoch)throw new AuthFailure('expired');return result;}
    catch(error){if(authError(error).key==='expired'&&epoch===this.epoch)await this.signOut();throw error;}
  }
  platform<T>(call:(api:AuthApi,tokens:Tokens,language:Language)=>Promise<T>){return this.platformRead(tokens=>call(this.api,tokens,this.language));}
  /** Re-read user and organization (after a 402 or when the member says the invoice was paid). */
  async refreshAccess(){
    const tokens=this.tokens;if(!tokens||this.state.status!=='signedIn')return;const epoch=this.epoch;
    try{const session=await this.validate(tokens);if(epoch===this.epoch&&this.state.status==='signedIn')this.set({status:'signedIn',session});}
    catch(error){if(authError(error).key==='expired'&&epoch===this.epoch)await this.signOut();}
  }
  savedCards(signal?:AbortSignal){
   if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.savedCards(tokens,this.language,signal));
  }
  registerSavedCard(input:CardRegistration){
   if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.registerSavedCard(tokens,this.language,input));
  }
  makeDefaultCard(id:string){
   if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.makeDefaultCard(tokens,this.language,id));
  }
  removeSavedCard(id:string){
   if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.removeSavedCard(tokens,this.language,id));
  }
  payWithSavedCard(invoice:string,cardId:string,expectedAmount:string){
   if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.payWithSavedCard(tokens,this.language,invoice,cardId,expectedAmount));
  }
  /** Herd above the contracted tier: any member reads it; only the admin moves the plan up. */
  planUsage(signal?:AbortSignal){
   if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.planUsage(tokens,this.language,signal));
  }
  planUpgradePreview(segment:string){
   if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.planUpgradePreview(tokens,this.language,segment));
  }
  planUpgradeConfirm(values:PlanUpgradePreview){
   if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.planUpgradeConfirm(tokens,this.language,values));
  }
  invoicePayment(invoice:string,method:PaymentMethod){if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.invoicePayment(tokens,this.language,invoice,method));}
  saveProfileDocument(document: string) {
    return this.workspaceRead(tokens => this.api.saveProfileDocument(tokens, this.language, document));
  }
  saveProfileContacts(contacts: UserContact[]) {
    return this.workspaceRead(tokens => this.api.saveProfileContacts(tokens, this.language, contacts));
  }
  organizationContacts(signal?: AbortSignal) {
    return this.workspaceRead(tokens => this.api.organizationContacts(tokens, this.language, signal));
  }
  saveOrganizationContact(draft: OrganizationContactDraft, id?: string) {
    return this.workspaceRead(tokens => this.api.saveOrganizationContact(tokens, this.language, draft, id));
  }
  removeOrganizationContact(id: string) {
    return this.workspaceRead(tokens => this.api.removeOrganizationContact(tokens, this.language, id));
  }
  profile(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.profile(tokens,this.language,signal),['profile',[]]);}
  farms(page:number,signal?:AbortSignal){
    if(this.state.status!=='signedIn'||!canReadAgenda(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(tokens=>this.api.farms(tokens,this.language,page,signal),['farms',[page]]);
  }
  organizationFarm(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.organizationFarm(tokens,this.language,signal),['organization-farm',[]]);}
  searchEntities(query:SearchQuery,signal?:AbortSignal){
    if(this.state.status!=='signedIn'||!canSearch(this.state.session.user,query.kind))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(tokens=>this.api.searchEntities(tokens,this.language,query,signal));
  }
  getSessionEpoch(){return this.epoch;}
  private inventoryRead<T>(read:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]){
    if(this.state.status!=='signedIn'||!canReadInventory(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read,cache);
  }
  inventorySummary(signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventorySummary(tokens,this.language,signal),['inventorySummary',[]]);}
  inventoryChoices(signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryChoices(tokens,this.language,signal));}
  inventoryPage(query:InventoryQuery,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryPage(tokens,this.language,query,signal),query.kind==='suppliers'?undefined:['inventoryPage',[query]]);}
  inventoryDetail(kind:'items'|'suppliers',id:string,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryDetail(tokens,this.language,kind,id,signal),kind==='items'?['inventoryDetail',[kind,id]]:undefined);}
  inventoryFormChoices(signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryFormChoices(tokens,this.language,signal));}
  inventoryMovements(query:MovementQuery,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryMovements(tokens,this.language,query,signal));}
  inventoryMovement(id:string,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryMovement(tokens,this.language,id,signal));}
  inventoryLot(id:string,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.inventoryLot(tokens,this.language,id,signal),['inventoryLot',[id]]);}
  private financeRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canReadFinance(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  financeStats(signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeStats(tokens,this.language,signal));}
  financeProjection(days:number,signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeProjection(tokens,this.language,days,signal));}
  financeTransactions(query:TransactionQuery,signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeTransactions(tokens,this.language,query,signal));}
  financeTransaction(id:string,signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeTransaction(tokens,this.language,id,signal));}
  financeCategories(signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeCategories(tokens,this.language,signal));}
  financeAccounts(signal?:AbortSignal){return this.financeRead(tokens=>this.api.financeAccounts(tokens,this.language,signal));}
  private financeSaving=false;
  /** One financial write at a time, revalidating the user and organization against the server before posting. */
  private async financeMutation<T>(operation:(tokens:Tokens,current:()=>void)=>Promise<T>){
    if(this.financeSaving)throw new AuthFailure('unsupported');this.financeSaving=true;
    try{return await this.financeRead(async tokens=>{
      const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||epoch!==this.epoch)throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);current();if(!canWriteFinance(user))throw new AuthFailure('unsupported');
      const organization=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||organization.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      return operation(tokens,current);
    });}finally{this.financeSaving=false;}
  }
  createFinanceTransaction(input:TransactionInput){return this.financeMutation(async(tokens,current)=>{
    const value=transactionInputSchema.parse(input);
    const [categories,accounts]=await Promise.all([this.api.financeCategories(tokens,this.language),this.api.financeAccounts(tokens,this.language)]);current();
    if(!categories.some(c=>c.id===value.category&&c.is_active)||value.bank_account&&!accounts.some(a=>a.id===value.bank_account&&a.is_active))throw new AuthFailure('unsupported');
    return this.api.createFinanceTransaction(tokens,this.language,value);
  });}
  settleFinanceTransaction(id:string,input:SettlementInput){return this.financeMutation(async(tokens,current)=>{
    const row=await this.api.financeTransaction(tokens,this.language,id);current();
    if(!canSettle(row))throw new FinanceChanged();
    await this.api.settleFinanceTransaction(tokens,this.language,id,input);
  });}
  reverseFinanceTransaction(id:string,input:ReversalInput){return this.financeMutation(async(tokens,current)=>{
    const row=await this.api.financeTransaction(tokens,this.language,id);current();
    if(!canReverse(row)||(activePayment(row)?.id??undefined)!==input.payment)throw new FinanceChanged();
    await this.api.reverseFinanceTransaction(tokens,this.language,id,input);
  });}
  private cropsRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canReadCrops(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  plantations(query:PlantationQuery,signal?:AbortSignal){return this.cropsRead(tokens=>this.api.plantations(tokens,this.language,query,signal));}
  plantation(id:string,signal?:AbortSignal){return this.cropsRead(tokens=>this.api.plantation(tokens,this.language,id,signal));}
  plantationDashboard(id:string,signal?:AbortSignal){return this.cropsRead(tokens=>this.api.plantationDashboard(tokens,this.language,id,signal));}
  cropsDashboard(signal?:AbortSignal){return this.cropsRead(tokens=>this.api.cropsDashboard(tokens,this.language,signal));}
  cropFields(signal?:AbortSignal){return this.cropsRead(tokens=>this.api.cropFields(tokens,this.language,signal));}
  cropItems(categories:string[],signal?:AbortSignal){return this.cropsRead(tokens=>this.api.cropItems(tokens,this.language,categories,signal));}
  private cropsSaving=false;
  /** One crop write at a time; the server derives lot, prices, stock consumption and finance sync. */
  private async cropsMutation<T>(operation:(tokens:Tokens,user:Session['user'])=>Promise<T>){
    if(this.cropsSaving)throw new AuthFailure('unsupported');this.cropsSaving=true;
    try{return await this.cropsRead(async tokens=>{
      const epoch=this.epoch;const user=await this.api.user(tokens,this.language);
      if(this.state.status!=='signedIn'||epoch!==this.epoch||user.id!==this.state.session.user.id)throw new AuthFailure('expired');
      if(!canWriteCrops(user))throw new AuthFailure('unsupported');
      return operation(tokens,user);
    });}finally{this.cropsSaving=false;}
  }
  savePlantation(input:PlantationInput,id?:string){return this.cropsMutation(tokens=>this.api.savePlantation(tokens,this.language,input,id));}
  createCropOperation(input:CropOperationInput){return this.cropsMutation((tokens,user)=>{const value=cropOperationSchema.parse(input);return this.api.createCropOperation(tokens,this.language,value.kind,operationPayload(value,user.access.can_view_financial));});}
  cropActivities(kind:CropActivityKind,plantation:string,page:number,signal?:AbortSignal){return this.cropsRead(tokens=>this.api.cropActivities(tokens,this.language,kind,plantation,page,signal));}
  private structureRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canReadStructures(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  farmStructures(query:StructureQuery,signal?:AbortSignal){return this.structureRead(tokens=>this.api.farmStructures(tokens,this.language,query,signal));}
  farmStructure(id:string,signal?:AbortSignal){return this.structureRead(tokens=>this.api.farmStructure(tokens,this.language,id,signal));}
  private supportRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canUseSupport(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  supportTickets(query:TicketQuery,signal?:AbortSignal){return this.supportRead(tokens=>this.api.supportTickets(tokens,this.language,query,signal));}
  supportTicket(id:string,signal?:AbortSignal){return this.supportRead(tokens=>this.api.supportTicket(tokens,this.language,id,signal));}
  supportMessages(id:string,page:number,signal?:AbortSignal){return this.supportRead(tokens=>this.api.supportMessages(tokens,this.language,id,page,signal));}
  private supportSaving=false;
  private async supportWrite<T>(operation:(tokens:Tokens)=>Promise<T>){
    if(this.supportSaving)throw new AuthFailure('unsupported');this.supportSaving=true;
    try{return await this.supportRead(operation);}finally{this.supportSaving=false;}
  }
  openSupportTicket(input:OpenTicketInput){return this.supportWrite(tokens=>this.api.openSupportTicket(tokens,this.language,input));}
  replySupportTicket(id:string,input:ReplyInput){return this.supportWrite(tokens=>this.api.replySupportTicket(tokens,this.language,id,input));}
  uploadSupportAttachment(id:string,messageId:string,file:PickedFile,version:number,requestKey:string){return this.supportWrite(tokens=>this.api.uploadSupportAttachment(tokens,this.language,id,messageId,file,version,requestKey));}
  /** URL plus current authorization for a private attachment; read right before downloading so the token is fresh. */
  supportAttachmentRequest(id:string,attachmentId:string){return this.supportRead(async tokens=>this.api.supportAttachmentRequest(tokens,this.language,id,attachmentId));}
  transitionSupportTicket(id:string,status:'resolved'|'closed'|'open',version:number){return this.supportWrite(tokens=>this.api.transitionSupportTicket(tokens,this.language,id,status,version));}
  private assistantRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canUseAssistant(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  aiUsage(signal?:AbortSignal){return this.assistantRead(tokens=>this.api.aiUsage(tokens,this.language,signal));}
  aiConversations(page:number,signal?:AbortSignal){return this.assistantRead(tokens=>this.api.aiConversations(tokens,this.language,page,signal));}
  aiConversation(id:string,signal?:AbortSignal){return this.assistantRead(tokens=>this.api.aiConversation(tokens,this.language,id,signal));}
  private asking=false;
  createAiConversation(title:string){return this.assistantRead(tokens=>this.api.createAiConversation(tokens,this.language,title));}
  async askAi(id:string,question:string){if(this.asking)throw new AuthFailure('unsupported');this.asking=true;try{return await this.assistantRead(tokens=>this.api.askAi(tokens,this.language,id,question));}finally{this.asking=false;}}
  teamMembers(signal?:AbortSignal){if(this.state.status!=='signedIn'||!canReadTeam(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.teamMembers(tokens,this.language,signal));}
  /** Member management (organization admin). The user is re-read before each write. */
  private teamWrite<T>(request:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canManageMembers(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(async tokens=>{const user=await this.api.user(tokens,this.language);if(!canManageMembers(user))throw new AuthFailure('unsupported');return request(tokens);});
  }
  memberActivity(pageSize:number,signal?:AbortSignal){
   if(this.state.status!=='signedIn'||!canManageMembers(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
   return this.workspaceRead(tokens=>this.api.memberActivity(tokens,this.language,pageSize,signal));
  }
  memberOptions(signal?:AbortSignal){if(this.state.status!=='signedIn'||!canManageMembers(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.memberOptions(tokens,this.language,signal));}
  createMember(body:Record<string,unknown>){return this.teamWrite(tokens=>this.api.createMember(tokens,this.language,body));}
  updateMember(id:string,body:Record<string,unknown>){return this.teamWrite(tokens=>this.api.updateMember(tokens,this.language,id,body));}
  cattleSales(production:'beef'|'dairy',farm?:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canReadCattleSales(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.cattleSales(tokens,this.language,production,farm,signal));}
  private selling=false;
  dairySales(query:{farm?:string;search?:string;page:number},signal?:AbortSignal){if(this.state.status!=='signedIn'||!canReadCattleSales(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.dairySales(tokens,this.language,query,signal));}
  sellDairyAnimals(command:DairySaleCommand){if(this.state.status!=='signedIn'||!canSellCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.sellDairyAnimals(tokens,this.language,command));}
  deleteDairySale(id:string){if(this.state.status!=='signedIn'||!canSellCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.deleteDairySale(tokens,this.language,id));}
  async registerCattleSale(production:'beef'|'dairy',batch:string,input:CattleSaleInput){
    if(this.selling)throw new AuthFailure('unsupported');this.selling=true;
    try{return await this.workspaceRead(async tokens=>{const user=await this.api.user(tokens,this.language);if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id)throw new AuthFailure('expired');if(!canSellCattle(user))throw new AuthFailure('unsupported');return this.api.registerCattleSale(tokens,this.language,production,batch,input);});}
    finally{this.selling=false;}
  }
  private reportRead<T>(kind:ReportKind,read:(tokens:Tokens)=>Promise<T>){if(this.state.status!=='signedIn'||!canReadReport(this.state.session.user,kind))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(read);}
  lowStockReport(signal?:AbortSignal){return this.reportRead('low-stock',tokens=>this.api.lowStockReport(tokens,this.language,signal));}
  expiryReport(days:number,signal?:AbortSignal){return this.reportRead('expiry',tokens=>this.api.expiryReport(tokens,this.language,days,signal));}
  herdInventoryReport(signal?:AbortSignal){return this.reportRead('herd',tokens=>this.api.herdInventoryReport(tokens,this.language,signal));}
  dairyReport(tab:DairyReportTab,query:DairyReportQuery,signal?:AbortSignal){return this.reportRead('dairy',tokens=>this.api.dairyReport(tokens,this.language,tab,query,signal));}
  saveDairyCosts(farm:string|null,values:DairyCosts){if(this.state.status!=='signedIn'||!canWriteDairyCosts(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.reportRead('dairy',tokens=>this.api.saveDairyCosts(tokens,this.language,farm,values));}
  generateAdvanceInvoice(){if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.generateAdvanceInvoice(tokens,this.language));}
  planInvoices(signal?:AbortSignal){if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.planInvoices(tokens,this.language,signal));}
  // First access, end of the free trial and welcome tour: the server checks the admin role and the stage.
  onboardingState(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.onboardingState(tokens,this.language,signal));}
  planCatalog(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.planCatalog(tokens,this.language,signal));}
  onboardingPreview(segments:SegmentSelection[],cycle:BillingCycle,coupon:string,signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.onboardingPreview(tokens,this.language,segments,cycle,coupon,signal));}
  /** Accept the terms; the refreshed access opens the app (and the welcome tour). */
  async onboardingComplete(segments:SegmentSelection[],cycle:BillingCycle,coupon:string,termsVersion:string){await this.workspaceRead(tokens=>this.api.onboardingComplete(tokens,this.language,segments,cycle,coupon,termsVersion));await this.refreshAccess();}
  savePaymentMethod(method:PaymentMethod){return this.workspaceRead(tokens=>this.api.savePaymentMethod(tokens,this.language,method));}
  async confirmSubscription(){const result=await this.workspaceRead(tokens=>this.api.confirmSubscription(tokens,this.language));await this.refreshAccess();return result;}
  async finishWelcomeTour(){try{await this.workspaceRead(tokens=>this.api.finishWelcomeTour(tokens,this.language));}finally{await this.refreshAccess();}}
  myOrganization(signal?:AbortSignal){if(this.state.status!=='signedIn'||!canReadOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(tokens=>this.api.myOrganization(tokens,this.language,signal));}
  /** Promo code on the subscription: organization admin only (re-read before sending). */
  redeemCoupon(code:string){if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(async tokens=>{const user=await this.api.user(tokens,this.language);if(!canEditOrganization(user))throw new AuthFailure('unsupported');return this.api.redeemCoupon(tokens,this.language,code);});}
  // Documentation favorites and improvement protocols (profile).
  wikiFavorites(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.wikiFavorites(tokens,this.language,signal),['wikiFavorites',[]]);}
  improvementRequests(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.improvementRequests(tokens,this.language,signal),['improvementRequests',[]]);}
  // Organization backup (plan section 15): administrator only, server is the authority.
  accountSecurity(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.accountSecurity(tokens,this.language,signal));}
  revokeOtherSessions(){return this.workspaceRead(tokens=>this.api.revokeOtherSessions(tokens,this.language));}
  startAuthenticator(password:string){return this.workspaceRead(tokens=>this.api.startAuthenticator(tokens,this.language,password));}
  enableAuthenticator(code:string){return this.workspaceRead(tokens=>this.api.enableAuthenticator(tokens,this.language,code));}
  disableAuthenticator(password:string,code:string){return this.workspaceRead(tokens=>this.api.disableAuthenticator(tokens,this.language,password,code));}
  changeCurrentPassword(old:string,password:string,confirmation:string){return this.workspaceRead(tokens=>this.api.changeCurrentPassword(tokens,this.language,old,password,confirmation));}
  backupOverview(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.backupOverview(tokens,this.language,signal));}
  saveBackupPolicy(input:BackupPolicyInput){return this.workspaceRead(tokens=>this.api.saveBackupPolicy(tokens,this.language,input));}
  runBackup(){return this.workspaceRead(tokens=>this.api.runBackup(tokens,this.language));}
  // QR labels (plan section 13).
  // A label read before is answered offline from the local copy (72 h); the send revalidates everything on the server.
  resolveQr(token:string,signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.resolveQr(tokens,this.language,token,signal),['qr',[token]]);}
  inspections(kind:'asset'|'batch',objectId:string,signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.inspections(tokens,this.language,kind,objectId,signal),['inspections',[kind,objectId]]);}
  recordInspection(input:InspectionInput){return this.workspaceRead(tokens=>this.api.recordInspection(tokens,this.language,input));}
  planPurchase(item:string,expectedDate:string|null){return this.workspaceRead(tokens=>this.api.planPurchase(tokens,this.language,item,expectedDate));}
  weeklySummary(farm?:string,signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.weeklySummary(tokens,this.language,farm,signal));}
  gettingStarted(signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.gettingStarted(tokens,this.language,signal));}
  updateGettingStarted(action:'postpone'|'resume'){return this.workspaceRead(tokens=>this.api.updateGettingStarted(tokens,this.language,action));}
  milkClosing(month:string,farm:string,signal?:AbortSignal){return this.workspaceRead(tokens=>this.api.milkClosing(tokens,this.language,month,farm,signal));}
  openMilkClosing(month:string,farm:string){return this.workspaceRead(tokens=>this.api.openMilkClosing(tokens,this.language,month,farm));}
  milkClosingAction(id:string,action:MilkClosingAction,body:Record<string,unknown>={}){return this.workspaceRead(tokens=>this.api.milkClosingAction(tokens,this.language,id,action,body));}
  /** Optional setup step after the first access; access is refreshed so the app continues. */
  async finishOrganizationSetup(action:'save'|'later'){
    const tokens=this.tokens;
    if(!tokens||this.state.status!=='signedIn')throw new AuthFailure('expired');
    await this.api.finishOrganizationSetup(tokens,this.language,action);
    await this.refreshAccess();
  }
  updateOrganization(input:OrganizationUpdate){if(this.state.status!=='signedIn'||!canEditOrganization(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(async tokens=>{const user=await this.api.user(tokens,this.language);if(!canEditOrganization(user))throw new AuthFailure('unsupported');return this.api.updateOrganization(tokens,this.language,input);});}
  private inventorySaving=false;
  private async inventoryMutation<T>(operation:(tokens:Tokens,current:()=>void,user:Session['user'])=>Promise<T>){
    if(this.inventorySaving)throw new AuthFailure('unsupported');this.inventorySaving=true;
    try{return await this.inventoryRead(async tokens=>{
      const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||epoch!==this.epoch)throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);current();if(!canWriteInventory(user))throw new AuthFailure('unsupported');
      const organization=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||organization.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      return operation(tokens,current,user);
    });}finally{this.inventorySaving=false;}
  }
  saveInventory(command:InventoryCommand){return this.inventoryMutation(async(tokens,current)=>{
      const value=inventoryCommandSchema.parse(command);
      const choices=await this.api.inventoryFormChoices(tokens,this.language);current();
      if(value.record&&!value.record.ativo)throw new AuthFailure('unsupported');
      if(value.kind==='items'){
        if(!value.record&&(!choices.unidades.some(c=>c.value===value.values.unidade_medida)||value.values.categorias.some(c=>!choices.categorias.some(o=>o.value===c))))throw new AuthFailure('unsupported');
        if(value.values.especie_animal&&!choices.especies.some(c=>c.value===value.values.especie_animal))throw new AuthFailure('unsupported');
      }else if(!choices.tipos_contrato.some(c=>c.value===value.values.tipo_contrato))throw new AuthFailure('unsupported');
      current();return this.api.saveInventory(tokens,this.language,value);
    });}
  countInventory(lotId:string,itemId:string,unit:string,input:StockCountInput){return this.inventoryMutation(async(tokens,current)=>{
    const values=stockCountSchema.parse(input);
    const [lot,item]=await Promise.all([this.api.inventoryLot(tokens,this.language,lotId),this.api.inventoryDetail(tokens,this.language,'items',itemId)]);current();
    if(lot.item!==itemId||!lot.ativo||!item.ativo||!('unidade_medida' in item)||item.unidade_medida!==unit)throw new AuthFailure('unsupported');
    return this.api.countInventory(tokens,this.language,lotId,values,unit);
  });}
  private clinicRead<T>(read:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]){if(this.state.status!=='signedIn'||!canReadClinic(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(read,cache);}
  clinicOptions(signal?:AbortSignal){return this.clinicRead(tokens=>this.api.clinicOptions(tokens,this.language,signal));}
  clinicPage(query:ClinicQuery,signal?:AbortSignal){return this.clinicRead(tokens=>this.api.clinicPage(tokens,this.language,query,signal));}
  clinicDetail(id:string,query:ClinicQuery,signal?:AbortSignal){return this.clinicRead(tokens=>this.api.clinicDetail(tokens,this.language,id,query,signal));}
  clinicAnimals(query:ClinicQuery,signal?:AbortSignal){
    if(this.isOffline())return this.offlineClinicAnimals(query);
    return this.clinicRead(tokens=>this.api.clinicAnimals(tokens,this.language,query,signal));
  }
  /** Offline exam/treatment: animals from the farms downloaded on the device (offline/farmDownload.ts). */
  private async offlineClinicAnimals(query:ClinicQuery){
    if(this.state.status!=='signedIn'||!canReadClinic(this.state.session.user))throw new AuthFailure('unsupported');
    const scope=this.snapshotScope();if(!scope)throw new AuthFailure('offline');
    const keys=await this.local!.listKeys(scope,'farmBundle:').catch(()=>[] as string[]);
    const bundles:Bundle[]=[];
    for(const key of keys.filter(key=>/:herd:(dairy|beef):animals$/.test(key))){const hit=await this.local!.readSnapshot(scope,key).catch(()=>null);if(hit)bundles.push(hit.data as Bundle);}
    if(!bundles.length)throw new AuthFailure('offline');
    return clinicAnimalsFromBundles(bundles,clinicQuerySchema.parse(query));
  }
  vaccinationOptions(signal?:AbortSignal){return this.clinicRead(tokens=>this.api.vaccinationOptions(tokens,this.language,signal));}
  vaccinationTargets(query:VaccinationQuery,signal?:AbortSignal){return this.clinicRead(tokens=>this.api.vaccinationTargets(tokens,this.language,query,signal));}
  vaccinationVaccines(query:VaccinationQuery,signal?:AbortSignal){return this.clinicRead(tokens=>this.api.vaccinationVaccines(tokens,this.language,query,signal));}
  private vaccinationBusy=false;
  private vaccinationReview?:{token:string;key:string;epoch:number};
  private async vaccinationMutation<T>(operation:(tokens:Tokens,current:()=>void,user:Session['user'])=>Promise<T>){
    if(this.vaccinationBusy||this.state.status!=='signedIn'||!canWriteClinic(this.state.session.user))throw new AuthFailure('unsupported');this.vaccinationBusy=true;
    try{return await this.clinicRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);current();if(!canWriteClinic(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      return operation(tokens,current,user);
    });}finally{this.vaccinationBusy=false;}
  }
  async previewVaccination(input:VaccinationInput){return this.vaccinationMutation(async(tokens,current,user)=>{
    this.vaccinationReview=undefined;const command=vaccinationInputSchema.parse(input);
    const targets=await this.api.vaccinationTargets(tokens,this.language,{kind:command.target_kind,target:command.target,farm:command.expected_farm,page:1,search:''});current();
    const target=targets.results.find(r=>r.id===command.target&&r.farm===command.expected_farm);if(!target||user.access.role==='operator'&&!user.access.livestock_species?.includes(target.species))throw new AuthFailure('unsupported');
    const review=await this.api.previewVaccination(tokens,this.language,command);current();validateVaccinationReview(review,command);
    this.vaccinationReview={token:review.preview_token,key:vaccinationKey(command),epoch:this.epoch};return review;
  });}
  async confirmVaccination(input:VaccinationInput,review:VaccinationReview){return this.vaccinationMutation(async(tokens,current,user)=>{
    const value=vaccinationReviewSchema.parse(review);validateVaccinationReview(value,input);const held=this.vaccinationReview;
    if(!held||held.epoch!==this.epoch||held.token!==value.preview_token||held.key!==vaccinationKey(input)||user.access.role==='operator'&&!user.access.livestock_species?.includes(value.target.species))throw new AuthFailure('unsupported');
    current();this.vaccinationReview=undefined;return this.api.confirmVaccination(tokens,this.language,value);
  });}
  healthOptions(signal?:AbortSignal){return this.clinicRead(tokens=>this.api.healthOptions(tokens,this.language,signal),['health-options',[]]);}
  private healthSaving=false;
  async createHealthRecord(input:HealthInput,key?:string){
    if(this.healthSaving||this.state.status!=='signedIn'||!canWriteClinic(this.state.session.user))throw new AuthFailure('unsupported');this.healthSaving=true;
    try{return await this.clinicRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const value=healthInputSchema.parse(input);const user=await this.api.user(tokens,this.language);current();if(!canWriteClinic(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      const choices=await this.api.healthOptions(tokens,this.language);current();if(value.application_date>choices.today||!choices.treatment_types.some(row=>row.value===value.treatment_type))throw new AuthFailure('unsupported');
      const animals=await this.api.clinicAnimals(tokens,this.language,{kind:'health',page:1,search:'',species:'',start:'',end:'',animal:value.animal,farm:value.expected_farm});current();const animal=animals.results.find(row=>row.id===value.animal&&row.farm===value.expected_farm);if(!animal||user.access.role==='operator'&&!user.access.livestock_species?.includes(animal.species))throw new AuthFailure('unsupported');
      current();return this.api.createHealthRecord(tokens,this.language,value,key);
    });}finally{this.healthSaving=false;}
  }
  private medicationRead<T>(read:(tokens:Tokens)=>Promise<T>){if(this.state.status!=='signedIn'||!canApplyMedication(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.clinicRead(read);}
  medicationOptions(signal?:AbortSignal){return this.medicationRead(tokens=>this.api.medicationOptions(tokens,this.language,signal));}
  medicationLots(page:number,search:string,signal?:AbortSignal){return this.medicationRead(tokens=>this.api.medicationLots(tokens,this.language,page,search,signal));}
  private medicationReview?:{token:string;key:string;epoch:number};
  async previewMedication(input:MedicationInput){if(this.state.status!=='signedIn'||!canApplyMedication(this.state.session.user))throw new AuthFailure('unsupported');return this.vaccinationMutation(async(tokens,current,user)=>{
    this.medicationReview=undefined;if(!canApplyMedication(user))throw new AuthFailure('unsupported');const command=medicationInputSchema.parse(input);
    const animals=await this.api.clinicAnimals(tokens,this.language,{kind:'health',page:1,search:'',species:'bovinos',start:'',end:'',animal:command.animal,farm:command.expected_farm});current();if(!animals.results.some(row=>row.id===command.animal&&row.farm===command.expected_farm&&row.species==='bovinos'))throw new AuthFailure('unsupported');
    const review=await this.api.previewMedication(tokens,this.language,command);current();validateMedicationReview(review,command);this.medicationReview={token:review.preview_token,key:medicationKey(command),epoch:this.epoch};return review;
  });}
  async confirmMedication(input:MedicationInput,review:MedicationReview){if(this.state.status!=='signedIn'||!canApplyMedication(this.state.session.user))throw new AuthFailure('unsupported');return this.vaccinationMutation(async(tokens,current,user)=>{
    if(!canApplyMedication(user))throw new AuthFailure('unsupported');const value=medicationReviewSchema.parse(review);validateMedicationReview(value,input);const held=this.medicationReview;
    if(!held||held.epoch!==this.epoch||held.token!==value.preview_token||held.key!==medicationKey(input))throw new AuthFailure('unsupported');current();this.medicationReview=undefined;return this.api.confirmMedication(tokens,this.language,value);
  });}
  private veterinaryRead<T>(read:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]){
    if(this.state.status!=='signedIn'||!canUseVeterinary(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(read,cache);
  }
  // Saved on the device so "Lançar atendimento" opens offline (decision of 03/12/2026).
  vetWorkspace(signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetWorkspace(tokens,this.language,signal),['vet-workspace',[]]);}
  vetAnimals(signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetAnimals(tokens,this.language,signal),['vet-animals',[]]);}
  vetHerd(input: HerdQuery, signal?: AbortSignal) {
    return this.veterinaryRead(tokens => this.api.vetHerd(tokens, this.language, input, signal));
  }
  vetHerdHistory(id: string, signal?: AbortSignal) {
    return this.veterinaryRead(tokens => this.api.vetHerdHistory(tokens, this.language, id, signal));
  }
  vetReport(input: ReportQuery, signal?: AbortSignal) {
    return this.veterinaryRead(tokens => this.api.vetReport(tokens, this.language, input, signal));
  }
  vetBilling(month: string, client?: string, signal?: AbortSignal) {
    return this.veterinaryRead(tokens => this.api.vetBilling(tokens, this.language, month, client, signal));
  }
  vetFarms(signal?: AbortSignal) {
    return this.veterinaryRead(tokens => this.api.vetFarms(tokens, this.language, signal));
  }
  vetDeleteClient(id: string) {
    return this.veterinaryRead(tokens => this.api.vetDeleteClient(tokens, this.language, id));
  }
  vetSaveClient(input: VetClientCommand) {
    return this.veterinaryRead(tokens => this.api.vetSaveClient(tokens, this.language, input));
  }
  vetSettle(input: VetSettlementCommand) {
    return this.veterinaryRead(tokens => this.api.vetSettle(tokens, this.language, input));
  }
  vetClients(signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetClients(tokens,this.language,signal),['vet-clients',[]]);}
  vetAttachments(animal:string,signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetAttachments(tokens,this.language,animal,signal));}
  uploadVetAttachment(animal:string,file:PickedFile,key:string){
    if(this.state.status!=='signedIn'||!canUseVeterinary(this.state.session.user)||this.state.session.user.access.read_only)return Promise.reject(new AuthFailure('unsupported'));
    return this.veterinaryRead(tokens=>this.api.uploadVetAttachment(tokens,this.language,animal,file,key));
  }
  vetAttachmentRequest(id:string){return this.veterinaryRead(async tokens=>this.api.vetAttachmentRequest(tokens,this.language,id));}
  vetInputLots(signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetInputLots(tokens,this.language,signal));}
  vetHistory(animal:string,signal?:AbortSignal){return this.veterinaryRead(tokens=>this.api.vetHistory(tokens,this.language,animal,signal));}
  vetLookup(client:string,q:string,signal?:AbortSignal){
    if(this.isOffline())return this.offlineVetLookup(client,q);
    return this.veterinaryRead(tokens=>this.api.vetLookup(tokens,this.language,client,q,signal));
  }
  /** Offline: the animal's last known state from the saved list picks the questions; the server checks it again on send. */
  private async offlineVetLookup(client:string,q:string):Promise<VetLookup>{
    if(this.state.status!=='signedIn'||!canUseVeterinary(this.state.session.user))throw new AuthFailure('unsupported');
    const scope=this.snapshotScope();const key=snapshotKey('vet-animals',[]);const hit=scope&&key?await this.local!.readSnapshot(scope,key).catch(()=>null):null;
    const list=vetAnimalListSchema.safeParse(hit?.data);
    return offlineLookup(list.success?list.data:[],client,q);
  }
  private vetSaving=false;
  /** One procedure at a time; access is revalidated with the server just before sending. */
  async vetRegister(payload:Record<string,unknown>,key?:string){
    if(this.vetSaving)throw new AuthFailure('unsupported');this.vetSaving=true;
    try{return await this.veterinaryRead(async tokens=>{
      const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||!canUseVeterinary(user))throw new AuthFailure('unsupported');
      return this.api.vetRegister(tokens,this.language,payload,key);
    });}finally{this.vetSaving=false;}
  }
  private notificationRead<T>(read:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]){
    if(this.state.status!=='signedIn'||!canReadNotifications(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.workspaceRead(read,cache);
  }
  notifications(query:NotificationQuery,signal?:AbortSignal){return this.notificationRead(tokens=>this.api.notifications(tokens,this.language,query,signal));}
  // Detail kept as a local copy (snapshot policy), so a push tapped without network opens it (plan section 6).
  notification(id:string,archived:boolean,signal?:AbortSignal){return this.notificationRead(tokens=>this.api.notification(tokens,this.language,id,archived,signal),['notification',[id,archived]]);}
  notificationCount(signal?:AbortSignal){return this.notificationRead(tokens=>this.api.notificationCount(tokens,this.language,signal));}
  notificationPreferences(signal?:AbortSignal){return this.notificationRead(tokens=>this.api.notificationPreferences(tokens,this.language,signal));}
  /** Registers this device for push (Expo token). The token is removed again on sign-out. */
  async registerPushDevice(device:PushRegistration){
    const tokens=this.tokens;
    if(!tokens||this.state.status!=='signedIn')throw new AuthFailure('expired');
    const epoch=this.epoch;
    const result=await this.api.registerPushDevice(tokens,this.language,device);
    if(epoch!==this.epoch)throw new AuthFailure('expired');
    this.pushToken=device.permission==='granted'?device.token:null;
    return result;
  }
  pushDevices(signal?:AbortSignal){return this.notificationRead(tokens=>this.api.pushDevices(tokens,this.language,signal));}
  async removePushDeviceById(id:string){
    const tokens=this.tokens;
    if(!tokens||this.state.status!=='signedIn')throw new AuthFailure('expired');
    await this.api.removePushDeviceById(tokens,this.language,id);
  }
  async removePushDevice(){
    const tokens=this.tokens,token=this.pushToken;
    this.pushToken=null;
    if(tokens&&token)await this.api.removePushDevice(tokens,this.language,token);
  }
  telegramConnection(signal?: AbortSignal) {
    return this.notificationRead(tokens => this.api.telegramConnection(tokens, this.language, signal));
  }
  updateTelegramConnection(action: TelegramConnectionAction) {
    return this.notificationMutation((tokens, current) =>
      this.api.updateTelegramConnection(tokens, this.language, action).then(result => {
        current();
        return result;
      }));
  }
  private notificationSaving=false;
  private async notificationMutation<T>(write:(tokens:Tokens,current:()=>void,user:Session['user'])=>Promise<T>){
    if(this.notificationSaving)throw new AuthFailure('unsupported');this.notificationSaving=true;
    try{return await this.notificationRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.epoch!==epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);current();if(!canReadNotifications(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      return write(tokens,current,user);
    });}finally{this.notificationSaving=false;}
  }
  changeNotification(id:string,archived:boolean,action:'read'|'archive'|'restore'){return this.notificationMutation(async(tokens,current)=>{await this.api.notification(tokens,this.language,id,archived);current();return this.api.changeNotification(tokens,this.language,id,archived,action);});}
  saveNotificationPreferences(input:PreferenceValues,record:Preferences){return this.notificationMutation(async(tokens,current,user)=>{const patch=preferencesPatch(input,record);const allowed=preferenceFields(user);if(Object.keys(patch).some(key=>key!=='expected_updated_at'&&key!=='frequency'&&!allowed.includes(key as typeof allowed[number])))throw new AuthFailure('unsupported');current();return this.api.saveNotificationPreferences(tokens,this.language,input,record);});}
  dailyFeeding(query:FeedingQuery,signal?:AbortSignal){
    if(this.state.status!=='signedIn'||!canReadDailyFeeding(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(tokens=>this.api.dailyFeeding(tokens,this.language,query,signal),['dailyFeeding',[query]]);
  }
  private feedingSaving=false;
  async saveDailyFeeding(command:FeedingCommand,reconcile=false){
    if(this.feedingSaving||this.state.status!=='signedIn'||!canWriteDailyFeeding(this.state.session.user))throw new AuthFailure('unsupported');this.feedingSaving=true;
    try{return await this.workspaceRead(async tokens=>{
      const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const input=feedingCommandSchema.parse(command);const user=await this.api.user(tokens,this.language);current();
      if(!canWriteDailyFeeding(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      if(!reconcile){const page=feedingBatchPage.parse(await this.api.dailyFeeding(tokens,this.language,{production:input.production,resource:'batches',batch:input.batch,farm:input.farm,page:1,search:''}));current();if(page.date!==input.date||!page.results.some(row=>row.id===input.batch&&row.farm===input.farm))throw new AuthFailure('unsupported');}
      current();return this.api.saveDailyFeeding(tokens,this.language,input);
    });}finally{this.feedingSaving=false;}
  }
  feedPage(kind:'formulas'|'producoes',page:number,search='',signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.feedPage(tokens,this.language,kind,page,search,signal));}
  correctFeedProduction(id: string, edit?: { formula: string; date: string; quantidade_teorica: string; quantidade_real: string }) {
    return this.inventoryMutation(async (tokens, current) => {
      current();
      return this.api.correctFeedProduction(tokens, this.language, id, edit);
    });
  }
  feedDetail(kind:'formulas'|'producoes',id:string,signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.feedDetail(tokens,this.language,kind,id,signal));}
  saveFeedFormula(input:FormulaInput,record?:Formula){return this.inventoryMutation(async(tokens,current)=>{
    const values=formulaInputSchema.parse(input);const choices=await this.api.inventoryFormChoices(tokens,this.language);current();
    if(values.especie_animal&&!choices.especies.some(row=>row.value===values.especie_animal)||record&&!record.ativa)throw new AuthFailure('unsupported');
    return this.api.saveFeedFormula(tokens,this.language,values,record);
  });}
  previewFeed(input:ProductionInput){return this.inventoryMutation(async(tokens,current)=>{
    const values=productionInputSchema.parse(input);const result=await this.api.previewFeed(tokens,this.language,values);current();
    if(!sameProduction(values,result))throw new AuthFailure('unsupported');return result;
  });}
  confirmFeed(input:ProductionInput,review:FeedPreview){return this.inventoryMutation(async(tokens,current)=>{
    const values=productionInputSchema.parse(input);if(!sameProduction(values,review))throw new AuthFailure('unsupported');current();return this.api.confirmFeed(tokens,this.language,review.preview_token);
  });}
  stockLaunchOptions(signal?:AbortSignal){return this.inventoryRead(tokens=>this.api.stockLaunchOptions(tokens,this.language,signal));}
  previewStockLaunch(input:LaunchInput){return this.inventoryMutation(async(tokens,current,user)=>{
    const value=launchInputSchema.parse(input);if(value.tipo==='compra'&&!user.access.can_view_financial)throw new AuthFailure('unsupported');
    const result=await this.api.previewStockLaunch(tokens,this.language,value);current();if(!sameLaunch(value,result))throw new AuthFailure('unsupported');return result;
  });}
  confirmStockLaunch(input:LaunchInput,preview:LaunchPreview){return this.inventoryMutation(async(tokens,current,user)=>{
    const value=launchInputSchema.parse(input);if(!sameLaunch(value,preview)||(value.tipo==='compra'&&!user.access.can_view_financial))throw new AuthFailure('unsupported');
    current();return this.api.confirmStockLaunch(tokens,this.language,preview.preview_token);
  });}
  private cattleRead<T>(read:(tokens:Tokens)=>Promise<T>,cache?:[string,unknown[]]){
    if(this.state.status!=='signedIn'||!canReadCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read,cache);
  }
  private swineRead<T>(read:(tokens:Tokens)=>Promise<T>){
    if(this.state.status!=='signedIn'||!canOpenModule(this.state.session.user.access,'swine'))return Promise.reject(new AuthFailure('unsupported'));
    return this.workspaceRead(read);
  }
  swinePhasePage(phase:SwinePhase,page:number,pageSize:number,signal?:AbortSignal){
    return this.swineRead(tokens=>this.api.swinePhasePage(tokens,this.language,{phase,page,page_size:pageSize},signal));
  }
  semenSales(signal?: AbortSignal) {
    if (this.state.status !== 'signedIn' || !canReadSwineSales(this.state.session.user)) {
      return Promise.reject(new AuthFailure('unsupported'));
    }
    return this.swineRead(tokens => this.api.semenSales(tokens, this.language, signal));
  }
  sellSemenDoses(command: SemenSaleCommand) {
    if (this.state.status !== 'signedIn' || !canReadSwineSales(this.state.session.user)) {
      return Promise.reject(new AuthFailure('unsupported'));
    }
    return this.swineRead(tokens => this.api.sellSemenDoses(tokens, this.language, command));
  }
  swineSales(signal?: AbortSignal) {
    if (this.state.status !== 'signedIn' || !canReadSwineSales(this.state.session.user)) {
      return Promise.reject(new AuthFailure('unsupported'));
    }
    return this.swineRead(tokens => this.api.swineSales(tokens, this.language, signal));
  }
  swineLaborHistory(query: LaborQuery, signal?: AbortSignal) {
    if (this.state.status !== 'signedIn' || !canReadSwineLabor(this.state.session.user)) {
      return Promise.reject(new AuthFailure('unsupported'));
    }
    return this.swineRead(tokens => this.api.swineLaborHistory(tokens, this.language, query, signal));
  }
  private swineLaborSaving = false;
  /** Create (or, with `replaces`, correct) a labor expense after revalidating user and organization. */
  async saveSwineLabor(input: LaborCommand, replaces?: string) {
    return this.swineLaborWrite(tokens => this.api.saveSwineLabor(tokens, this.language, input, replaces));
  }
  async cancelSwineLabor(id: string) {
    return this.swineLaborWrite(tokens => this.api.cancelSwineLabor(tokens, this.language, id));
  }
  private async swineLaborWrite<T>(send: (tokens: Tokens) => Promise<T>) {
    if (this.swineLaborSaving || this.state.status !== 'signedIn' || !canWriteSwineLabor(this.state.session.user)) {
      throw new AuthFailure('unsupported');
    }
    this.swineLaborSaving = true;
    try {
      return await this.swineRead(async tokens => {
        const epoch = this.epoch;
        if (this.state.status !== 'signedIn') throw new AuthFailure('expired');
        const { user: sessionUser, organization } = this.state.session;
        const user = await this.api.user(tokens, this.language);
        if (this.epoch !== epoch) throw new AuthFailure('expired');
        if (!canWriteSwineLabor(user)) throw new AuthFailure('unsupported');
        const org = await this.api.organization(tokens, this.language);
        if (this.epoch !== epoch) throw new AuthFailure('expired');
        if (user.id !== sessionUser.id || org.id !== organization.id) {
          await this.signOut();
          throw new AuthFailure('expired');
        }
        return send(tokens);
      });
    } finally {
      this.swineLaborSaving = false;
    }
  }
  swineRecordDetail(phase:SwinePhase,id:string,signal?:AbortSignal){
    return this.swineRead(tokens=>this.api.swineRecordDetail(tokens,this.language,phase,id,signal));
  }
  swineDiagnosisOptions(id:string,signal?:AbortSignal){
    return this.swineRead(tokens=>this.api.swineDiagnosisOptions(tokens,this.language,id,signal));
  }
  swineBatchHistory(id:string,page:number,pageSize:number,signal?:AbortSignal){
    return this.swineRead(tokens=>this.api.swineBatchHistory(tokens,this.language,id,page,pageSize,signal));
  }
  private swineWeightSaving=false;
  async registerSwineBatchWeight(id:string,input:SwineBatchWeightCommand){
    if(this.swineWeightSaving||this.state.status!=='signedIn'||!canWriteSwine(this.state.session.user))throw new AuthFailure('unsupported');
    this.swineWeightSaving=true;
    try{return await this.swineRead(async tokens=>{
      const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const command=swineBatchWeightCommandSchema.parse(input);
      const user=await this.api.user(tokens,this.language);current();
      if(!canWriteSwine(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      current();
      return this.api.registerSwineBatchWeight(tokens,this.language,id,command);
    });}finally{this.swineWeightSaving=false;}
  }
  private swineMatingSaving=false;
  async registerSwineMating(id:string,input:SwineMatingCommand){
    if(this.swineMatingSaving||this.state.status!=='signedIn'||!canWriteSwine(this.state.session.user))throw new AuthFailure('unsupported');
    this.swineMatingSaving=true;
    try{return await this.swineRead(async tokens=>{
      const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const command=swineMatingCommandSchema.parse(input);
      const user=await this.api.user(tokens,this.language);current();
      if(!canWriteSwine(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      current();
      return this.api.registerSwineMating(tokens,this.language,id,command);
    });}finally{this.swineMatingSaving=false;}
  }
  swineTransitionOptions(kind: SwineTransitionKind, id: string, signal?: AbortSignal) {
    return this.swineRead(tokens => this.api.swineTransitionOptions(tokens, this.language, kind, id, signal));
  }
  private swineTransitionSaving = false;
  async recordSwineTransition(id: string, input: SwineTransitionInput) {
    if (this.swineTransitionSaving || this.state.status !== 'signedIn' || !canWriteSwine(this.state.session.user)) {
      throw new AuthFailure('unsupported');
    }
    this.swineTransitionSaving = true;
    try {
      return await this.swineRead(async tokens => {
        const epoch = this.epoch;
        if (this.state.status !== 'signedIn') throw new AuthFailure('expired');
        const { user: sessionUser, organization } = this.state.session;
        const user = await this.api.user(tokens, this.language);
        if (this.epoch !== epoch) throw new AuthFailure('expired');
        if (!canWriteSwine(user) || (input.kind === 'sale' && !user.access.can_view_financial)) throw new AuthFailure('unsupported');
        const org = await this.api.organization(tokens, this.language);
        if (this.epoch !== epoch) throw new AuthFailure('expired');
        if (user.id !== sessionUser.id || org.id !== organization.id) {
          await this.signOut();
          throw new AuthFailure('expired');
        }
        return this.api.recordSwineTransition(tokens, this.language, id, input);
      });
    } finally {
      this.swineTransitionSaving = false;
    }
  }
  swineBirthOptions(id:string,signal?:AbortSignal){
    return this.swineRead(tokens=>this.api.swineBirthOptions(tokens,this.language,id,signal));
  }
  private swineBirthSaving=false;
  async recordSwineBirth(id:string,input:SwineBirthInput){
    if(this.swineBirthSaving||this.state.status!=='signedIn'||!canWriteSwine(this.state.session.user))throw new AuthFailure('unsupported');
    this.swineBirthSaving=true;
    try{return await this.swineRead(async tokens=>{
      const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const command=swineBirthInputSchema.parse(input);
      const user=await this.api.user(tokens,this.language);current();
      if(!canWriteSwine(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      // A retry after an uncertain response may find the pregnancy already closed (409);
      // the server then decides by request_key: same command returns the receipt, otherwise 409.
      let options:Awaited<ReturnType<AuthApi['swineBirthOptions']>>|null=null;
      try{options=await this.api.swineBirthOptions(tokens,this.language,id);}catch(error){if(!(isAxiosError(error)&&error.response?.status===409))throw error;}
      current();
      if(options&&!matchesSwineBirth(options,command))throw new SwineBirthContextChanged();
      current();
      return this.api.recordSwineBirth(tokens,this.language,id,command);
    });}finally{this.swineBirthSaving=false;}
  }
  private swineDiagnosisSaving=false;
  async recordSwineDiagnosis(id:string,input:SwineDiagnosisInput){
    if(this.swineDiagnosisSaving||this.state.status!=='signedIn'||!canWriteSwine(this.state.session.user))throw new AuthFailure('unsupported');
    this.swineDiagnosisSaving=true;
    try{return await this.swineRead(async tokens=>{
      const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};
      const command=swineDiagnosisInputSchema.parse(input);
      const user=await this.api.user(tokens,this.language);current();
      if(!canWriteSwine(user))throw new AuthFailure('unsupported');
      const org=await this.api.organization(tokens,this.language);current();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      const options=await this.api.swineDiagnosisOptions(tokens,this.language,id);current();
      if(!matchesSwineDiagnosis(options,command))throw new SwineDiagnosisContextChanged();
      current();
      return this.api.saveSwineDiagnosis(tokens,this.language,id,command);
    });}finally{this.swineDiagnosisSaving=false;}
  }
  birthOptions(id:string,production:Production,farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.birthOptions(tokens,this.language,id,production,farm,signal));}
  private birthReview?:{token:string;key:string;epoch:number;id:string;production:Production};
  async previewBirth(id:string,production:Production,input:BirthInput){return this.matingMutation(async(tokens,current)=>{this.birthReview=undefined;const value=birthInputSchema.parse(input);const options=await this.api.birthOptions(tokens,this.language,id,production,value.expected_farm);current();if(options.animal.version!==value.animal_version||options.pregnancy.id!==value.expected_pregnancy||options.pregnancy.version!==value.pregnancy_version||value.date<options.earliest_date||value.date>options.today)throw new BirthContextChanged();const review=await this.api.previewBirth(tokens,this.language,id,production,value);current();this.birthReview={token:review.preview_token,key:birthKey(value),epoch:this.epoch,id,production};return review;});}
  async confirmBirth(id:string,production:Production,input:BirthInput,review:BirthReview){return this.matingMutation(async(tokens,current)=>{const value=birthReviewSchema.parse(review);try{validateBirthReview(value,input);}catch{throw new BirthContextChanged();}const held=this.birthReview;if(!held||held.epoch!==this.epoch||held.id!==id||held.production!==production||held.token!==value.preview_token||held.key!==birthKey(input))throw new BirthContextChanged();current();this.birthReview=undefined;return this.api.confirmBirth(tokens,this.language,id,production,value);});}
  matingOptions(id:string,production:Production,farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.matingOptions(tokens,this.language,id,production,farm,signal));}
  dairyMatingSemenLots(date:string,page:number,signal?:AbortSignal,search?:string){
    return this.cattleRead(tokens=>this.api.dairyMatingSemenLots(tokens,this.language,date,page,signal,search));
  }
  matingSires(page:number,search:string,signal?:AbortSignal,production?:Production){if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.matingSires(tokens,this.language,page,search,signal,production));}
  private matingBusy=false;
  private matingReview?:{token:string;key:string;epoch:number;id:string;production:Production};
  private async matingMutation<T>(operation:(tokens:Tokens,current:()=>void)=>Promise<T>){if(this.matingBusy||this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))throw new AuthFailure('unsupported');this.matingBusy=true;
    try{return await this.cattleRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||epoch!==this.epoch)throw new AuthFailure('expired');};const user=await this.api.user(tokens,this.language);current();if(!canCreateCattle(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}return operation(tokens,current);});}finally{this.matingBusy=false;}
  }
  async previewMating(id:string,production:Production,input:MatingInput){return this.matingMutation(async(tokens,current)=>{this.matingReview=undefined;const value=matingInputSchema.parse(input);const options=await this.api.matingOptions(tokens,this.language,id,production,value.expected_farm);current();if(options.animal.version!==value.animal_version||!options.types.includes(value.mating_type)||value.mating_date>options.today||options.earliest_date&&value.mating_date<options.earliest_date)throw new MatingContextChanged();const review=await this.api.previewMating(tokens,this.language,id,production,value);current();this.matingReview={token:review.preview_token,key:matingKey(value),epoch:this.epoch,id,production};return review;});}
  async confirmMating(id:string,production:Production,input:MatingInput,review:MatingReview){return this.matingMutation(async(tokens,current)=>{const value=matingReviewSchema.parse(review);try{validateMatingReview(value,input);}catch{throw new MatingContextChanged();}const held=this.matingReview;if(!held||held.epoch!==this.epoch||held.id!==id||held.production!==production||held.token!==value.preview_token||held.key!==matingKey(input))throw new MatingContextChanged();current();this.matingReview=undefined;return this.api.confirmMating(tokens,this.language,id,production,value);});}
  diagnosisOptions(id:string,production:Production,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.diagnosisOptions(tokens,this.language,id,production,farm,signal));}
  private diagnosisSaving=false;
  async saveDiagnosis(id:string,production:Production,input:DiagnosisInput){if(this.diagnosisSaving||this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))throw new AuthFailure('unsupported');this.diagnosisSaving=true;
    try{return await this.cattleRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};const value=diagnosisInputSchema.parse(input);
      const user=await this.api.user(tokens,this.language);current();if(!canCreateCattle(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      const options=await this.api.diagnosisOptions(tokens,this.language,id,production,value.expected_farm);current();if(!matchesDiagnosis(options,value))throw new DiagnosisContextChanged();current();return this.api.saveDiagnosis(tokens,this.language,id,production,value);
    });}finally{this.diagnosisSaving=false;}
  }
  grazingTransferOptions(id:string,scope:EntryScope,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.grazingTransferOptions(tokens,this.language,id,scope,signal));}
  grazingTransferDestinations(id:string,scope:EntryScope,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.grazingTransferDestinations(tokens,this.language,id,scope,page,search,signal));}
  private grazingTransferReview?:{epoch:number;id:string;key:string};
  previewGrazingTransfer(id:string,input:GrazingTransferInput){return this.grazingEntryMutation(async(tokens,current)=>{this.grazingTransferReview=undefined;const value=transferInputSchema.parse(input),options=await this.api.grazingTransferOptions(tokens,this.language,id,value);current();if(options.occupation.version!==value.grazing_version||options.batch_version!==value.batch_version||value.date>options.today||value.date<options.occupation.entry_date)throw new GrazingTransferChanged();const review=await this.api.previewGrazingTransfer(tokens,this.language,id,value);current();this.grazingTransferReview={epoch:this.epoch,id,key:JSON.stringify(review)};return review;});}
  confirmGrazingTransfer(id:string,input:GrazingTransferInput,review:GrazingTransferReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=transferReviewSchema.parse(review);try{validateTransferReview(value,transferInputSchema.parse(input),id);}catch{throw new GrazingTransferChanged();}const held=this.grazingTransferReview;if(!held||held.epoch!==this.epoch||held.id!==id||held.key!==JSON.stringify(value)||transferKey(value.command)!==transferKey(input))throw new GrazingTransferChanged();current();this.grazingTransferReview=undefined;return this.api.confirmGrazingTransfer(tokens,this.language,id,value);});}
  grazingExitOptions(id:string,scope:EntryScope,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.grazingExitOptions(tokens,this.language,id,scope,signal));}
  private grazingExitReview?:{id:string;epoch:number;token:string;key:string};
  previewGrazingExit(id:string,input:ExitInput){return this.grazingEntryMutation(async(tokens,current)=>{this.grazingExitReview=undefined;const value=exitInputSchema.parse(input);const options=await this.api.grazingExitOptions(tokens,this.language,id,value);current();if(options.occupation.version!==value.grazing_version||value.exit_date>options.today||value.exit_date<options.occupation.entry_date)throw new GrazingExitChanged();const review=await this.api.previewGrazingExit(tokens,this.language,id,value);current();this.grazingExitReview={id,epoch:this.epoch,token:review.preview_token,key:exitKey(value)};return review;});}
  confirmGrazingExit(id:string,input:ExitInput,review:ExitReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=exitReviewSchema.parse(review);try{validateExitReview(value,input,id);}catch{throw new GrazingExitChanged();}const held=this.grazingExitReview;if(!held||held.id!==id||held.epoch!==this.epoch||held.token!==value.preview_token||held.key!==exitKey(input))throw new GrazingExitChanged();current();this.grazingExitReview=undefined;return this.api.confirmGrazingExit(tokens,this.language,id,value);});}
  grazingEntryOptions(scope:EntryScope,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.grazingEntryOptions(tokens,this.language,scope,signal));}
  grazingEntryBatches(scope:EntryScope,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.grazingEntryBatches(tokens,this.language,scope,page,search,signal));}
  private grazingEntryBusy=false;
  private grazingEntryReview?:{epoch:number;token:string;key:string};
  private async grazingEntryMutation<T>(operation:(tokens:Tokens,current:()=>void)=>Promise<T>){if(this.grazingEntryBusy||this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))throw new AuthFailure('unsupported');this.grazingEntryBusy=true;try{return await this.cattleRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};const user=await this.api.user(tokens,this.language);current();if(!canEnterPasture(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}return operation(tokens,current);});}finally{this.grazingEntryBusy=false;}}
  previewGrazingEntry(input:EntryInput){return this.grazingEntryMutation(async(tokens,current)=>{this.grazingEntryReview=undefined;const value=entryInputSchema.parse(input);const options=await this.api.grazingEntryOptions(tokens,this.language,value);current();if(options.pasture.version!==value.pasture_version||value.entry_date>options.today)throw new GrazingEntryChanged();const review=await this.api.previewGrazingEntry(tokens,this.language,value);current();this.grazingEntryReview={epoch:this.epoch,token:review.preview_token,key:entryKey(value)};return review;});}
  confirmGrazingEntry(input:EntryInput,review:EntryReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=entryReviewSchema.parse(review);try{validateEntryReview(value,input);}catch{throw new GrazingEntryChanged();}const held=this.grazingEntryReview;if(!held||held.epoch!==this.epoch||held.token!==value.preview_token||held.key!==entryKey(input))throw new GrazingEntryChanged();current();this.grazingEntryReview=undefined;return this.api.confirmGrazingEntry(tokens,this.language,value);});}
  grazings(query:GrazingQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.grazings(tokens,this.language,query,signal));}
  grazing(id:string,query:GrazingQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.grazing(tokens,this.language,id,query,signal));}
  pastureFormOptions(farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.pastureFormOptions(tokens,this.language,farm,signal));}
  pastureFormRecord(id:string,farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.pastureFormRecord(tokens,this.language,id,farm,signal));}
  savePasture(command:PastureCommand){return this.grazingEntryMutation(async(tokens,current)=>{const c=pastureCommandSchema.parse(command);if(c.mode==='edit'){const record=await this.api.pastureFormRecord(tokens,this.language,c.id,c.farm);current();if(record.version!==c.version)throw new PastureContextChanged();}else{await this.api.pastureFormOptions(tokens,this.language,c.farm);current();}return this.api.savePasture(tokens,this.language,c);});}
  private weighingReview?:{epoch:number;key:string};
  reviewWeighing(id:string,farm:string,production:Production,signal?:AbortSignal){return this.grazingEntryMutation(async(tokens,current)=>{this.weighingReview=undefined;const review=await this.api.reviewWeighing(tokens,this.language,id,farm,production,signal);current();this.weighingReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmWeighing(review:WeighingReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=weighingReviewSchema.parse(review),held=this.weighingReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value))throw new WeighingReviewChanged();current();this.weighingReview=undefined;return this.api.confirmWeighing(tokens,this.language,value);});}
  weighingEdit(id:string,farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.weighingEdit(tokens,this.language,id,farm,production,signal));}
  updateWeighing(id:string,input:WeighingEditInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=weighingEditInputSchema.parse(input);const options=await this.api.weighingOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today)throw new WeighingContextChanged();return this.api.updateWeighing(tokens,this.language,id,value);});}
  cancelWeighing(id:string,input:WeighingCancelInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=weighingCancelInputSchema.parse(input);await this.api.weighingOptions(tokens,this.language,value.farm,value.production);current();return this.api.cancelWeighing(tokens,this.language,id,value);});}
  private collectiveMedicationReview?:{epoch:number;key:string};
  reviewCollectiveMedication(id:string,farm:string,production:Production,signal?:AbortSignal){return this.grazingEntryMutation(async(tokens,current)=>{this.collectiveMedicationReview=undefined;const review=await this.api.reviewCollectiveMedication(tokens,this.language,id,farm,production,signal);current();this.collectiveMedicationReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmCollectiveMedication(review:CollectiveMedicationReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=collectiveMedicationReviewSchema.parse(review),held=this.collectiveMedicationReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value))throw new CollectiveMedicationReviewChanged();current();this.collectiveMedicationReview=undefined;return this.api.confirmCollectiveMedication(tokens,this.language,value);});}
  private sanitaryReview?:{epoch:number;key:string};
  reviewSanitary(id:string,farm:string,production:Production,signal?:AbortSignal){return this.grazingEntryMutation(async(tokens,current)=>{this.sanitaryReview=undefined;const review=await this.api.reviewSanitary(tokens,this.language,id,farm,production,signal);current();this.sanitaryReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmSanitary(review:SanitaryReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=sanitaryReviewSchema.parse(review),held=this.sanitaryReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value))throw new SanitaryReviewChanged();current();this.sanitaryReview=undefined;return this.api.confirmSanitary(tokens,this.language,value);});}
  private castrationReview?:{epoch:number;key:string};
  reviewCastration(id:string,farm:string,production:Production,signal?:AbortSignal){return this.grazingEntryMutation(async(tokens,current)=>{this.castrationReview=undefined;const review=await this.api.reviewCastration(tokens,this.language,id,farm,production,signal);current();this.castrationReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmCastration(review:CastrationReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=castrationReviewSchema.parse(review),held=this.castrationReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value))throw new CastrationReviewChanged();current();this.castrationReview=undefined;return this.api.confirmCastration(tokens,this.language,value);});}
  followUpOptions(id:string,farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.followUpOptions(tokens,this.language,id,farm,production,signal));}
  followUpExecutions(id:string,farm:string,production:Production,search:string,page:number,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.followUpExecutions(tokens,this.language,id,farm,production,search,page,signal));}
  resolveFollowUp(id:string,input:FollowUpInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=followUpInputSchema.parse(input);current();return this.api.resolveFollowUp(tokens,this.language,id,value);});}
  sanitaryOptions(farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.sanitaryOptions(tokens,this.language,farm,production,signal));}
  sanitaryAnimals(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.sanitaryAnimals(tokens,this.language,farm,production,page,search,signal));}
  createCollectiveMedication(input:CollectiveMedicationInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=collectiveMedicationInputSchema.parse(input);const options=await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today||value.entries.length>options.max_participants)throw new WeighingContextChanged();return this.api.createCollectiveMedication(tokens,this.language,value);});}
  createSanitary(input:SanitaryInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=sanitaryInputSchema.parse(input);const options=await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today||value.entries.length>options.max_participants)throw new WeighingContextChanged();return this.api.createSanitary(tokens,this.language,value);});}
  collectiveMedicationEdit(id:string,farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.collectiveMedicationEdit(tokens,this.language,id,farm,production,signal));}
  updateCollectiveMedication(id:string,input:CollectiveMedicationEditInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=collectiveMedicationEditInputSchema.parse(input);const options=await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today)throw new WeighingContextChanged();return this.api.updateCollectiveMedication(tokens,this.language,id,value);});}
  cancelCollectiveMedication(id:string,input:CollectiveMedicationCancelInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=collectiveMedicationCancelInputSchema.parse(input);await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();return this.api.cancelCollectiveMedication(tokens,this.language,id,value);});}
  sanitaryEdit(id:string,farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.sanitaryEdit(tokens,this.language,id,farm,production,signal));}
  updateSanitary(id:string,input:SanitaryEditInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=sanitaryEditInputSchema.parse(input);const options=await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today)throw new WeighingContextChanged();return this.api.updateSanitary(tokens,this.language,id,value);});}
  cancelSanitary(id:string,input:SanitaryCancelInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=sanitaryCancelInputSchema.parse(input);await this.api.sanitaryOptions(tokens,this.language,value.farm,value.production);current();return this.api.cancelSanitary(tokens,this.language,id,value);});}
  castrationEdit(id:string,farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.castrationEdit(tokens,this.language,id,farm,production,signal));}
  updateCastration(id:string,input:CastrationEditInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=castrationEditInputSchema.parse(input);const options=await this.api.castrationOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today)throw new WeighingContextChanged();return this.api.updateCastration(tokens,this.language,id,value);});}
  cancelCastration(id:string,input:CastrationCancelInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=castrationCancelInputSchema.parse(input);await this.api.castrationOptions(tokens,this.language,value.farm,value.production);current();return this.api.cancelCastration(tokens,this.language,id,value);});}
  castrationOptions(farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.castrationOptions(tokens,this.language,farm,production,signal));}
  castrationAnimals(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.castrationAnimals(tokens,this.language,farm,production,page,search,signal));}
  createCastration(input:CastrationInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=castrationInputSchema.parse(input);const options=await this.api.castrationOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today||value.entries.length>options.max_participants)throw new WeighingContextChanged();return this.api.createCastration(tokens,this.language,value);});}
  weighingOptions(farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.weighingOptions(tokens,this.language,farm,production,signal),['weighingOptions',[farm,production]]);}
  weighingAnimals(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.weighingAnimals(tokens,this.language,farm,production,page,search,signal));}
  createWeighing(input:WeighingInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=weighingInputSchema.parse(input);const options=await this.api.weighingOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today||value.entries.length>options.max_participants)throw new WeighingContextChanged();return this.api.createWeighing(tokens,this.language,value);});}
  private managementRead<T>(read:(tokens:Tokens)=>Promise<T>){if(this.state.status!=='signedIn'||!canReadManagements(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(read);}
  classificationOptions(farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.classificationOptions(tokens,this.language,farm,production,signal));}
  classificationTargets(farm:string,production:Production,kind:'animals'|'batches',page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.classificationTargets(tokens,this.language,farm,production,kind,page,search,signal));}
  private classificationReview?:{epoch:number;key:string};
  previewClassification(input:ClassificationInput){return this.grazingEntryMutation(async(tokens,current)=>{this.classificationReview=undefined;const value=classificationInputSchema.parse(input),review=await this.api.previewClassification(tokens,this.language,value);current();this.classificationReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmClassification(input:ClassificationInput,review:ClassificationReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=classificationReviewSchema.parse(review);try{validateClassificationReview(value,classificationInputSchema.parse(input));}catch{throw new ClassificationChanged();}const held=this.classificationReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||classificationKey(value.command)!==classificationKey(input))throw new ClassificationChanged();current();this.classificationReview=undefined;return this.api.confirmClassification(tokens,this.language,value);});}
  private occurrenceBusy=false;
  private occurrenceResolutionContext?:{epoch:number;id:string;farm:string;production:Production;token:string;task:string};
  private occurrenceRead<T>(read:(tokens:Tokens)=>Promise<T>){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(read);}
  private async occurrenceMutation<T>(write:(tokens:Tokens,current:()=>void,user:Session['user'])=>Promise<T>){if(this.occurrenceBusy||this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))throw new AuthFailure('unsupported');this.occurrenceBusy=true;try{return await this.cattleRead(async tokens=>{const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};const user=await this.api.user(tokens,this.language);current();if(!canWriteOccurrence(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}return write(tokens,current,user);});}finally{this.occurrenceBusy=false;}}
  cattleOccurrenceOptions(farm:string,production:Production,signal?:AbortSignal){return this.occurrenceRead(tokens=>this.api.cattleOccurrenceOptions(tokens,this.language,farm,production,signal));}
  cattleOccurrenceMembers(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){return this.occurrenceRead(tokens=>this.api.cattleOccurrenceMembers(tokens,this.language,farm,production,page,search,signal));}
  cattleOccurrenceTargets(farm:string,production:Production,kind:'animals'|'batches',page:number,search:string,signal?:AbortSignal){return this.occurrenceRead(tokens=>this.api.cattleOccurrenceTargets(tokens,this.language,farm,production,kind,page,search,signal));}
  createCattleOccurrence(input:OccurrenceInput){return this.occurrenceMutation(async(tokens,current,user)=>{const value=occurrenceInputSchema.parse(input),options=await this.api.cattleOccurrenceOptions(tokens,this.language,value.farm,value.production);current();if(value.date>options.today)throw new CattleOccurrenceChanged();if(user.access.role==='operator'&&value.assigned_to!==user.id)throw new AuthFailure('unsupported');return this.api.createCattleOccurrence(tokens,this.language,value);});}
  async cattleOccurrenceResolutionOptions(id:string,farm:string,production:Production,signal?:AbortSignal){const epoch=this.epoch,value=await this.occurrenceRead(tokens=>this.api.cattleOccurrenceResolutionOptions(tokens,this.language,id,farm,production,signal));if(this.epoch!==epoch)throw new AuthFailure('expired');this.occurrenceResolutionContext={epoch,id,farm,production,token:value.context_token,task:value.task};return value;}
  resolveCattleOccurrence(id:string,input:OccurrenceResolutionInput){return this.occurrenceMutation(async(tokens,current)=>{const value=occurrenceResolutionInputSchema.parse(input),held=this.occurrenceResolutionContext;if(!held||held.epoch!==this.epoch||held.id!==id||held.farm!==value.farm||held.production!==value.production||held.token!==value.context_token)throw new CattleOccurrenceChanged();current();this.occurrenceResolutionContext=undefined;return this.api.resolveCattleOccurrence(tokens,this.language,id,value,held.task);});}
  private cattleCostRead<T>(read:(tokens:Tokens)=>Promise<T>){if(this.state.status!=='signedIn'||!canReadCattleCosts(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(async tokens=>{const epoch=this.epoch;const current=()=>{if(epoch!==this.epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');};const user=await this.api.user(tokens,this.language);current();if(!canReadCattleCosts(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}return read(tokens);});}
  cattleCostOptions(farm:string,production:Production,signal?:AbortSignal){return this.cattleCostRead(tokens=>this.api.cattleCostOptions(tokens,this.language,farm,production,signal));}
  cattleCostBatches(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){return this.cattleCostRead(tokens=>this.api.cattleCostBatches(tokens,this.language,farm,production,page,search,signal));}
  cattleCosts(query:CostQuery,signal?:AbortSignal){return this.cattleCostRead(tokens=>this.api.cattleCosts(tokens,this.language,query,signal));}
  milkTankMovements(query:TankMovementQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTankMovements(tokens,this.language,query,signal));}
  milkTankMovement(id:string,tank:string,farm:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTankMovement(tokens,this.language,id,tank,farm,signal));}
  milkTankQualities(query:TankQualityQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTankQualities(tokens,this.language,query,signal));}
  milkTankAntibioticAlerts(signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTankAntibioticAlerts(tokens,this.language,signal));}
  milkTankQuality(id:string,tank:string,farm:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTankQuality(tokens,this.language,id,tank,farm,signal));}
  tankRecordContext(input:TankWriteCommand){return this.cattleWrite(async(tokens,user,today,current)=>{
    const c=tankWriteCommandSchema.parse(input);if(!canWriteTankRecord(user,c.mode)||('date' in c&&c.date>today))throw new AuthFailure('unsupported');
    const tank=await this.api.milkTank(tokens,this.language,c.tank,c.farm);current();if(c.mode!=='cancel'&&!tank.is_active)throw new AuthFailure('unsupported');
    const movement=c.mode==='cancel'?await this.api.milkTankMovement(tokens,this.language,c.id,c.tank,c.farm):undefined;current();
    if(movement?.cancelled_at)throw new AuthFailure('unsupported');
    const available=c.mode==='movement'&&c.kind==='production'?await this.api.tankProductionAvailable(tokens,this.language,c.tank,c.farm,c.date):undefined;current();
    return {tank,movement,available};
  });}
  saveTankRecord(input:TankWriteCommand){return this.cattleWrite(async(tokens,user,today,current)=>{
    const c=tankWriteCommandSchema.parse(input);if(!canWriteTankRecord(user,c.mode)||('date' in c&&c.date>today))throw new AuthFailure('unsupported');
    const tank=await this.api.milkTank(tokens,this.language,c.tank,c.farm);current();if(c.mode!=='cancel'&&!tank.is_active)throw new AuthFailure('unsupported');
    if(c.mode==='cancel'){const row=await this.api.milkTankMovement(tokens,this.language,c.id,c.tank,c.farm);current();if(row.cancelled_at)throw new AuthFailure('unsupported');}
    current();return this.api.saveTankRecord(tokens,this.language,c);
  });}
  reconcileTankRecord(input:TankWriteCommand,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.reconcileTankRecord(tokens,this.language,input,signal));}
  tankFormOptions(farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canManageTank(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.tankFormOptions(tokens,this.language,farm,signal));}
  tankFormRecord(id:string,farm:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canManageTank(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.tankFormRecord(tokens,this.language,id,farm,signal));}
  private tankSaveBusy=false;
  async saveTank(command:TankCommand){if(this.tankSaveBusy||this.state.status!=='signedIn'||!canManageTank(this.state.session.user))throw new AuthFailure('unsupported');this.tankSaveBusy=true;try{return await this.cattleRead(async tokens=>{const epoch=this.epoch,current=()=>{if(this.state.status!=='signedIn'||this.epoch!==epoch)throw new AuthFailure('expired');};const c=tankCommandSchema.parse(command),user=await this.api.user(tokens,this.language);current();if(!canManageTank(user))throw new AuthFailure('unsupported');const org=await this.api.organization(tokens,this.language);current();if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||org.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}if(c.mode==='edit'){const record=await this.api.tankFormRecord(tokens,this.language,c.id,c.farm);current();if(record.version!==c.version)throw new TankContextChanged();}else{await this.api.tankFormOptions(tokens,this.language,c.farm);current();}return this.api.saveTank(tokens,this.language,c);});}finally{this.tankSaveBusy=false;}}
  milkTanks(query:TankQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTanks(tokens,this.language,query,signal));}
  milkTank(id:string,farm:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTank(tokens,this.language,id,farm,signal));}
  milkTrendOptions(farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTrendOptions(tokens,this.language,farm,signal));}
  milkTrendAnimals(query:MilkTrendQuery,page:number,search:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTrendAnimals(tokens,this.language,query,page,search,signal));}
  milkTrends(query:MilkTrendQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkTrends(tokens,this.language,query,signal));}
  private localDocumentOpen=false;
  isSelectingLocalDocument=()=>this.localDocumentOpen;
  async selectCattleImportFile(picker:()=>Promise<LoadedCsv|null>){
    if(this.localDocumentOpen||this.state.status!=='signedIn'||!canEnterPasture(this.state.session.user))throw new AuthFailure('unsupported');
    const epoch=this.epoch,userId=this.state.session.user.id,orgId=this.state.session.organization.id;this.localDocumentOpen=true;
    this.importReview=undefined;this.importCheckTicket=undefined;
    try{
      let selected:LoadedCsv|null=null,pickerError:unknown;
      try{selected=await picker();}catch(error){pickerError=error;}
      if(epoch!==this.epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');
      return await this.workspaceRead(async tokens=>{
        let session:Session;
        try{session=await this.validate(tokens);}catch(error){const failure=authError(error);if(epoch===this.epoch&&['expired','unsupported','invalidResponse'].includes(failure.key))await this.signOut();throw error;}
        if(epoch!==this.epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');
        if(session.user.id!==userId||session.organization.id!==orgId){await this.signOut();throw new AuthFailure('expired');}
        this.language=session.organization.language;this.set({status:'signedIn',session});
        if(session.user.force_password_change||!canEnterPasture(session.user))throw new AuthFailure('unsupported');
        if(pickerError)throw pickerError;return selected;
      });
    }finally{this.localDocumentOpen=false;}
  }
  private importReview?:{epoch:number;key:string;input:string};
  private importCheckTicket?:{epoch:number;token:string;input:string;key:string};
  reviewCattleImport(input:ImportPreviewInput){return this.grazingEntryMutation(async(tokens,current)=>{this.importReview=undefined;this.importCheckTicket=undefined;const value=importPreviewInputSchema.parse(input),review=await this.api.reviewCattleImport(tokens,this.language,value);current();this.importReview={epoch:this.epoch,key:JSON.stringify(review),input:importInputKey(value)};this.importCheckTicket={epoch:this.epoch,token:review.preview_token,input:importInputKey(value),key:JSON.stringify(review)};return review;});}
  confirmCattleImport(input:ImportPreviewInput,review:ImportReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=importReviewSchema.parse(review);try{validateImportReview(value,input);}catch{throw new CattleImportChanged();}const held=this.importReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||held.input!==importInputKey(input))throw new CattleImportChanged();current();this.importReview=undefined;return this.api.confirmCattleImport(tokens,this.language,input,value);});}
  checkCattleImport(input:ImportPreviewInput,review:ImportReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=importReviewSchema.parse(review),held=this.importCheckTicket;if(!held||held.epoch!==this.epoch||held.token!==value.preview_token||held.key!==JSON.stringify(value)||held.input!==importInputKey(input))throw new CattleImportChanged();current();return this.api.checkCattleImport(tokens,this.language,input,value);});}
  previewCattleImport(input:ImportPreviewInput){return this.grazingEntryMutation(async(tokens,current)=>{const value=importPreviewInputSchema.parse(input),result=await this.api.previewCattleImport(tokens,this.language,value);current();return result;});}
  private protocolTemplateReview?:{epoch:number;key:string};
  previewProtocolTemplate(input:ProtocolTemplateInput){return this.grazingEntryMutation(async(tokens,current)=>{this.protocolTemplateReview=undefined;const value=protocolTemplateInputSchema.parse(input),review=await this.api.previewProtocolTemplate(tokens,this.language,value);current();this.protocolTemplateReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmProtocolTemplate(input:ProtocolTemplateInput,review:ProtocolTemplateReview){return this.grazingEntryMutation(async(tokens,current)=>{const value=protocolTemplateReviewSchema.parse(review);try{validateProtocolTemplate(value,input);}catch{throw new ProtocolTemplateChanged();}const held=this.protocolTemplateReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||protocolTemplateKey(value.command)!==protocolTemplateKey(input))throw new ProtocolTemplateChanged();current();this.protocolTemplateReview=undefined;return this.api.confirmProtocolTemplate(tokens,this.language,value);});}
  protocolSemenMatings(scope:ProtocolExecutionScope,date:string,page:number,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.protocolSemenMatings(tokens,this.language,scope,date,page,signal));}
  protocolSemenLots(scope:ProtocolExecutionScope,date:string,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.protocolSemenLots(tokens,this.language,scope,date,page,search,signal));}
  private protocolSemenReview?:{epoch:number;key:string};
  previewProtocolSemen(input:ProtocolSemenInput){return this.occurrenceMutation(async(tokens,current)=>{this.protocolSemenReview=undefined;const value=protocolSemenInputSchema.parse(input),review=await this.api.previewProtocolSemen(tokens,this.language,value);current();this.protocolSemenReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmProtocolSemen(input:ProtocolSemenInput,review:ProtocolSemenReview){return this.occurrenceMutation(async(tokens,current)=>{const value=protocolSemenReviewSchema.parse(review);try{validateProtocolSemen(value,input);}catch{throw new ProtocolSemenChanged();}const held=this.protocolSemenReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||protocolSemenKey(value.command)!==protocolSemenKey(input))throw new ProtocolSemenChanged();current();this.protocolSemenReview=undefined;return this.api.confirmProtocolSemen(tokens,this.language,value);});}
  protocolExecutionOptions(scope:ProtocolExecutionScope,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.protocolExecutionOptions(tokens,this.language,scope,signal));}
  private protocolExecutionReview?:{epoch:number;key:string};
  previewProtocolExecution(input:ProtocolExecutionInput){return this.occurrenceMutation(async(tokens,current)=>{this.protocolExecutionReview=undefined;const value=protocolExecutionInputSchema.parse(input),review=await this.api.previewProtocolExecution(tokens,this.language,value);current();this.protocolExecutionReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmProtocolExecution(input:ProtocolExecutionInput,review:ProtocolExecutionReview){return this.occurrenceMutation(async(tokens,current)=>{const value=protocolExecutionReviewSchema.parse(review);try{validateProtocolExecution(value,input);}catch{throw new ProtocolExecutionChanged();}const held=this.protocolExecutionReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||protocolExecutionKey(value.command)!==protocolExecutionKey(input))throw new ProtocolExecutionChanged();current();this.protocolExecutionReview=undefined;return this.api.confirmProtocolExecution(tokens,this.language,value);});}
  protocolStartOptions(farm:string,production:Production,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.protocolStartOptions(tokens,this.language,farm,production,signal));}
  protocolStartAnimals(farm:string,production:Production,page:number,search:string,signal?:AbortSignal){if(this.state.status!=='signedIn'||!canWriteOccurrence(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.protocolStartAnimals(tokens,this.language,farm,production,page,search,signal));}
  private protocolStartReview?:{epoch:number;key:string};
  previewProtocolStart(input:ProtocolStartInput){return this.occurrenceMutation(async(tokens,current,user)=>{this.protocolStartReview=undefined;const value=protocolStartInputSchema.parse(input);if(user.access.role==='operator'&&value.assigned_to!==user.id)throw new AuthFailure('unsupported');const review=await this.api.previewProtocolStart(tokens,this.language,value);current();this.protocolStartReview={epoch:this.epoch,key:JSON.stringify(review)};return review;});}
  confirmProtocolStart(input:ProtocolStartInput,review:ProtocolStartReview){return this.occurrenceMutation(async(tokens,current,user)=>{const value=protocolStartReviewSchema.parse(review);try{validateProtocolStart(value,input);}catch{throw new ProtocolStartChanged();}if(user.access.role==='operator'&&value.assigned_to.id!==user.id)throw new AuthFailure('unsupported');const held=this.protocolStartReview;if(!held||held.epoch!==this.epoch||held.key!==JSON.stringify(value)||protocolStartKey(value.command)!==protocolStartKey(input))throw new ProtocolStartChanged();current();this.protocolStartReview=undefined;return this.api.confirmProtocolStart(tokens,this.language,value);});}
  cattleProtocols(query:ProtocolQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleProtocols(tokens,this.language,query,signal));}
  cattleProtocol(id:string,query:ProtocolQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleProtocol(tokens,this.language,id,query,signal));}
  cattleOperations(query:CattleOperationQuery,signal?:AbortSignal){if(query.tab==='transfers'&&(this.state.status!=='signedIn'||!canReadManagements(this.state.session.user)))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.cattleOperations(tokens,this.language,query,signal));}
  cattleOperation(id:string,query:CattleOperationQuery,signal?:AbortSignal){if(query.tab==='transfers'&&(this.state.status!=='signedIn'||!canReadManagements(this.state.session.user)))return Promise.reject(new AuthFailure('unsupported'));return this.cattleRead(tokens=>this.api.cattleOperation(tokens,this.language,id,query,signal));}
  managements(query:ManagementQuery,signal?:AbortSignal){return this.managementRead(tokens=>this.api.managements(tokens,this.language,query,signal));}
  management(id:string,query:ManagementQuery,signal?:AbortSignal){return this.managementRead(tokens=>this.api.management(tokens,this.language,id,query,signal));}
  managementParticipants(id:string,query:ManagementQuery,farm:string,page:number,search:string,signal?:AbortSignal){return this.managementRead(tokens=>this.api.managementParticipants(tokens,this.language,id,query,farm,page,search,signal));}
  pastures(query:PastureQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.pastures(tokens,this.language,query,signal));}
  pasture(id:string,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.pasture(tokens,this.language,id,farm,signal));}
  reproductionPage(query:ReproductionQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.reproductionPage(tokens,this.language,query,signal));}
  dairyGroupDiagnosis(input: Parameters<AuthApi['dairyGroupDiagnosis']>[2], events=false) {
    if (this.state.status !== 'signedIn' || !canCreateCattle(this.state.session.user)) throw new AuthFailure('unsupported');
    return this.cattleRead(tokens => this.api.dairyGroupDiagnosis(tokens, this.language, input, events));
  }
  dairyReproductionAgenda(farm:string|undefined,period:'overdue'|'next_45_days',signal?:AbortSignal,page=1) {
    return this.cattleRead(tokens=>this.api.dairyReproductionAgenda(tokens,this.language,farm,period,signal,page));
  }
  recordDairyDryOff(id:string,farm:string,date:string,notes:string) {
    const user=this.state.status==='signedIn'?this.state.session.user:null;
    if(!user||!canCreateCattle(user)||!['admin','manager'].includes(user.access.role))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.recordDairyDryOff(tokens,this.language,id,farm,date,notes));
  }
  dairyReproductionPending(signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyReproductionPending(tokens,this.language,signal));}
  dairySanitaryAlerts(signal?:AbortSignal){return this.managementRead(tokens=>this.api.dairySanitaryAlerts(tokens,this.language,signal));}
  dairyAlertPreference(animal:string,values:import('../cattle/dairyReproductionContracts').DairyAlertPreference){
    if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.cattleRead(tokens=>this.api.dairyAlertPreference(tokens,this.language,animal,values));
  }
  dairyReproductionSummary(farm:string|undefined,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyReproductionSummary(tokens,this.language,farm,signal));}
  dairyPhaseKpis(phase:Parameters<AuthApi['dairyPhaseKpis']>[2],farm:string|undefined,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyPhaseKpis(tokens,this.language,phase,farm,signal));}
  dairyRecord(id:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyRecord(tokens,this.language,id,signal));}
  dairyCommand(id:string,farm:string,command:'record-heat'|'cancel-heat'|'breeding-exam'|'dairy-protocol-stage',body:Record<string,string>){
    if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.dairyCommand(tokens,this.language,id,farm,command,body));
  }
  dairyVaccines(id:string,farm:string,page:number,search:string,signal?:AbortSignal){
    return this.cattleRead(tokens=>this.api.dairyVaccines(tokens,this.language,id,farm,page,search,signal));
  }
  dairyVaccinate(id:string,farm:string,input:Parameters<AuthApi['dairyVaccinate']>[4]){
    if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.dairyVaccinate(tokens,this.language,id,farm,input));
  }
  dairyDryOff(id:string,farm:string,input:Parameters<AuthApi['dairyDryOff']>[4]){
    const user=this.state.status==='signedIn'?this.state.session.user:null;
    if(!user||!canCreateCattle(user)||!['admin','manager'].includes(user.access.role))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.dairyDryOff(tokens,this.language,id,farm,input));
  }
  dairyGoals(signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyGoals(tokens,this.language,signal));}
  saveDairyGoals(values:Record<string,string>){
    const user=this.state.status==='signedIn'?this.state.session.user:null;
    if(!user||!['admin','manager'].includes(user.access.role))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.saveDairyGoals(tokens,this.language,values));
  }
  dairyExit(id:string,farm:string,input:Parameters<AuthApi['dairyExit']>[4]){
    const user=this.state.status==='signedIn'?this.state.session.user:null;
    if(!user||!canCreateCattle(user)||!['admin','manager'].includes(user.access.role))throw new AuthFailure('unsupported');
    return this.cattleRead(tokens=>this.api.dairyExit(tokens,this.language,id,farm,input));
  }
  dairyBatches(farm:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyBatches(tokens,this.language,farm,signal));}
  dairyMedicationLots(signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyMedicationLots(tokens,this.language,signal));}
  dairyReproductionStockAlerts(signal?:AbortSignal,scope:'dairy-reproduction'|'dairy-operations'='dairy-reproduction') {
    return this.inventoryRead(tokens=>this.api.dairyReproductionStockAlerts(tokens,this.language,signal,scope));
  }
  reproductionAnimal(id:string,query:ReproductionQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.reproductionAnimal(tokens,this.language,id,query,signal));}
  cattleList(query:CattleQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleList(tokens,this.language,query,signal),query.withdrawal?undefined:['cattleList',[query]]);}
  cattleDetail(kind:CattleKind,id:string,production:Production,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleDetail(tokens,this.language,kind,id,production,farm,signal),['cattleDetail',[kind,id,production,farm??null]]);}
  cattleHistory(id:string,production:Production,page:number,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleHistory(tokens,this.language,id,production,page,farm,signal),['cattleHistory',[id,production,page,farm??null]]);}
  private cattleSaving=false;
  private async cattleWrite<T>(operation:(tokens:Tokens,user:Session['user'],today:string,assertCurrent:()=>void)=>Promise<T>){
    if(this.cattleSaving)throw new AuthFailure('unsupported');
    this.cattleSaving=true;
    try{return await this.cattleRead(async tokens=>{
      const epoch=this.epoch;
      const assertCurrent=()=>{if(epoch!==this.epoch||this.state.status!=='signedIn')throw new AuthFailure('expired');};
      const user=await this.api.user(tokens,this.language);assertCurrent();
      if(!canCreateCattle(user))throw new AuthFailure('unsupported');
      const organization=await this.api.organization(tokens,this.language);assertCurrent();
      if(this.state.status!=='signedIn'||user.id!==this.state.session.user.id||organization.id!==this.state.session.organization.id){await this.signOut();throw new AuthFailure('expired');}
      const options=await this.api.agendaOptions(tokens,this.language);assertCurrent();
      if(options.user_id!==user.id||options.read_only)throw new AuthFailure('unsupported');
      return operation(tokens,user,organizationDay(options.timezone),assertCurrent);
    });}finally{this.cattleSaving=false;}
  }
  saveCattleAnimal(values:AnimalInput,production:Production,farm?:string,id?:string,requestKey?:string,expected?:{userId:string;organizationId:string}){
    return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
      if(expected&&(user.id!==expected.userId||this.state.status!=='signedIn'||this.state.session.organization.id!==expected.organizationId))throw new AuthFailure('expired');
      const parsed=animalInputSchema(today).parse(values);
      if(requestKey&&!canSeeCattleValues(user)&&(parsed.purchase_value||parsed.supplier))throw new AuthFailure('unsupported');
      const payload=canSeeCattleValues(user)?parsed:{...parsed,purchase_value:undefined,supplier:undefined};
      if(id){const record=await this.api.cattleDetail(tokens,this.language,'animals',id,production,farm);assertCurrent();if(!('identifier' in record)||!canEditCattle(user,record))throw new AuthFailure('unsupported');}
      assertCurrent();return this.api.saveCattleAnimal(tokens,this.language,payload,production,farm,id,requestKey);
    });
  }
  recordCattleWeight(kind:CattleKind,id:string,production:Production,farm:string,values:WeightInput,requestKey?:string){
    return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
      const record=await this.api.cattleDetail(tokens,this.language,kind,id,production,farm);assertCurrent();
      if(!canWeighCattle(user,record)||!record.entry_date)throw new AuthFailure('unsupported');
      const payload=weightInputSchema(today,record.entry_date).parse(values);assertCurrent();
      return this.api.recordCattleWeight(tokens,this.language,kind,id,production,farm,payload,requestKey);
    });
  }
  dairyOverview(date:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.dairyOverview(tokens,this.language,date,signal),['dairyOverview',[date]]);}
  milkSummary(date:string,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkSummary(tokens,this.language,date,farm,signal));}
  milkPage(query:MilkQuery,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkPage(tokens,this.language,query,signal));}
  dairyWorksheet(route:import('../milk/dairyWorksheetContracts').WorksheetRoute,signal?:AbortSignal){
    return this.cattleRead(tokens=>this.api.dairyWorksheet(tokens,this.language,route,signal));
  }
  saveDairyWorksheet(command:import('../milk/dairyWorksheetContracts').WorksheetCommand){
    if(this.state.status!=='signedIn'||!canCreateCattle(this.state.session.user)||this.isOffline())return Promise.reject(new AuthFailure('unsupported'));
    return this.cattleRead(tokens=>this.api.saveDairyWorksheet(tokens,this.language,command));
  }
  reconcileDairyWorksheet(command:import('../milk/dairyWorksheetContracts').WorksheetCommand){
    return this.cattleRead(tokens=>this.api.reconcileDairyWorksheet(tokens,this.language,command));
  }
  milkDetail(mode:MilkCommand['mode'],id:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.milkDetail(tokens,this.language,mode,id,signal));}
  dairyFeedingHistory(farm:string,page:number,signal?:AbortSignal,filters?:DairyFeedHistoryFilters){
    if(this.state.status!=='signedIn'||!canReadDairyFeeding(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.cattleRead(tokens=>this.api.dairyFeedingHistory(tokens,this.language,farm,page,signal,filters));
  }
  dairyFeedingCatalog(query:DairyFeedingCatalogQuery,signal?:AbortSignal){
    if(this.state.status!=='signedIn'||!canReadDairyFeeding(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    return this.cattleRead(tokens=>this.api.dairyFeedingCatalog(tokens,this.language,dairyFeedingCatalogQuerySchema.parse(query),signal));
  }
  dairyFeedingReceipt(write:DairyFeedingWrite,signal?:AbortSignal){
    if(this.state.status!=='signedIn'||!canReadDairyFeeding(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    const value:DairyFeedingWrite=write.kind==='supply'
      ?{kind:'supply',command:dairyFeedingCommandSchema.parse(write.command)}
      :{kind:'cancel',command:dairyFeedingCancellationSchema.parse(write.command)};
    return this.cattleRead(tokens=>this.api.reconcileDairyFeeding(tokens,this.language,value,signal));
  }
  saveDairyFeeding(write:DairyFeedingWrite){
    if(this.state.status!=='signedIn'||!canWriteDairyFeeding(this.state.session.user))return Promise.reject(new AuthFailure('unsupported'));
    const value:DairyFeedingWrite=write.kind==='supply'
      ?{kind:'supply',command:dairyFeedingCommandSchema.parse(write.command)}
      :{kind:'cancel',command:dairyFeedingCancellationSchema.parse(write.command)};
    return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
      if(!canWriteDairyFeeding(user)||(value.kind==='supply'&&value.command.date>today))throw new AuthFailure('unsupported');
      assertCurrent();
      return this.api.saveDairyFeeding(tokens,this.language,value);
    });
  }
  saveMilk(command:MilkCommand,values:MilkValues){return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
    const value=milkCommandSchema.parse(command),payload=milkValuesSchema(value.mode).parse(values);
    if(value.date>today)throw new AuthFailure('unsupported');
    if(value.id){
      if(!['admin','manager'].includes(user.access.role))throw new AuthFailure('unsupported');
      const saved=await this.api.milkDetail(tokens,this.language,value.mode,value.id);assertCurrent();
      if('farm' in saved&&isPeriodMilkTotal(saved))throw new MilkPeriodReadOnly();
      if(saved.date!==value.date||('animal' in saved?(value.mode!=='individual'||saved.animal!==value.animal||saved.session!==value.session):saved.farm!==value.farm))throw new AuthFailure('unsupported');
    }
    if(value.mode==='total'&&!value.id){
      const summary=await this.api.milkSummary(tokens,this.language,value.date,value.farm);assertCurrent();
      if(summary.aggregate_mode||(summary.milked_cows??0)>0)throw new AuthFailure('unsupported');
    }
    if(value.mode==='individual'){
      const animal=await this.api.cattleDetail(tokens,this.language,'animals',value.animal,'dairy',value.farm);assertCurrent();
      if(!('identifier' in animal)||animal.gender!=='F'||animal.status!=='active'||!['Vaca','Matriz'].includes(animal.category))throw new AuthFailure('unsupported');
    }
    assertCurrent();return this.api.saveMilk(tokens,this.language,value,payload);
  });}
  cattleOverview(production:Production,farm?:string,signal?:AbortSignal){return this.cattleRead(tokens=>this.api.cattleOverview(tokens,this.language,production,farm,signal),['cattleOverview',[production,farm??null]]);}
  saveCattleBatch(values:BatchInput,production:Production,farm:string,id?:string){return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
    const payload=batchInputSchema(today).parse(values);
    if(id){const record=await this.api.cattleDetail(tokens,this.language,'batches',id,production,farm);assertCurrent();if(!('quantity' in record)||!canEditBatch(user,record)||(payload.birth_date&&record.entry_date&&payload.birth_date>record.entry_date))throw new AuthFailure('unsupported');}
    return this.api.saveCattleBatch(tokens,this.language,payload,production,farm,id);
  });}
  cattleTransfer(input:TransferInput,production:Production,farm:string,preview?:TransferPreview){return this.cattleWrite(async(tokens,user,today,assertCurrent)=>{
    if(!canTransfer(user))throw new AuthFailure('unsupported');
    const data=transferInput.parse(input);
    if(preview){if(!matchesPreview(data,preview,farm))throw new AuthFailure('unsupported');}
    else{
      if(data.date!==today)throw new AuthFailure('unsupported');
      await this.api.cattleDetail(tokens,this.language,'batches',data.source,production,farm);assertCurrent();
      await this.api.cattleDetail(tokens,this.language,'batches',data.destination,production,farm);assertCurrent();
    }
    return this.api.cattleTransfer(tokens,this.language,data,preview);
  });}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(state: SessionState) { this.state = state; this.listeners.forEach(listener => listener()); }
  private write(action: () => Promise<void>) {
    const task = this.writes.then(action);
    this.writes = task.catch(() => {});
    return task.catch(() => { throw new AuthFailure('storage'); });
  }
  private async validate(tokens: Tokens): Promise<Session> {
    const resolved = await this.resolve(tokens);
    if (resolved.kind !== 'organization') throw new AuthFailure('unsupported');
    return resolved.session;
  }
  /** Organization member or active platform team member (backoffice). Affiliate portal stays on the web. */
  private async resolve(tokens: Tokens): Promise<Resolved> {
    const user = await this.api.user(tokens, this.language);
    if (user.affiliate_portal_only) throw new AuthFailure('unsupported');
    if (user.is_platform_staff) return { kind: 'platform', session: { user, staff: await this.api.platformMe(tokens, this.language) } };
    const organization = await this.api.organization(tokens, this.language);
    return { kind: 'organization', session: { user, organization } };
  }
  /** Every call follows a successful server check, so it also refreshes the offline session (organizations only). */
  private enter(resolved: Resolved) {
    this.api.setOffline?.(false);
    if (resolved.kind === 'platform') { this.language = this.initialLanguage; void this.local?.clearSession().catch(() => {}); this.set({ status: 'platform', session: resolved.session }); return; }
    this.language = resolved.session.organization.language;
    void this.local?.saveSession(resolved.session, Date.now()).catch(() => {});
    this.set({ status: 'signedIn', session: resolved.session });
    this.prefetchOffline();
  }
  private lastPrefetch = 0;
  /**
   * Download for offline consultation (P08.01): agenda options, farms and the next 14 days of agenda, at most
   * every 30 minutes while online. Best effort: a failure here never affects the session.
   */
  private prefetchOffline() {
    if (!this.local || this.state.status !== 'signedIn' || this.state.offline || !canReadAgenda(this.state.session.user)) return;
    if (Date.now() - this.lastPrefetch < 30 * 60000) return;
    this.lastPrefetch = Date.now(); const epoch = this.epoch;
    void (async () => {
      const options = await this.agendaOptions();
      await this.farms(1).catch(() => {});
      const start = organizationDay(options.timezone); const end = shiftDay(start, AGENDA_WINDOW_DAYS - 1);
      const events: AgendaEvent[] = []; let complete = false;
      for (let page = 1; page <= AGENDA_WINDOW_PAGES; page += 1) {
        const data = await this.agenda({ start, end, domain: 'all', page, include_recorded: false });
        events.push(...data.results);
        if (!data.next) { complete = true; break; }
      }
      const scope = this.snapshotScope();
      if (scope && epoch === this.epoch) await this.local!.saveSnapshot(scope, AGENDA_WINDOW_KEY, { start, end, complete, events } satisfies AgendaWindow<AgendaEvent>);
    })().catch(() => { this.lastPrefetch = 0; });
  }
  /** Network failure while restoring: open the last confirmed session inside the offline window (7 days; the lock asks for biometrics/passcode). */
  private async enterOffline(epoch: number) {
    if (!this.local) return false;
    let tokens: Tokens | null = this.tokens;
    try { tokens ??= await this.vault.read(); } catch { return false; }
    const cached = await this.local.readSession().catch(() => null);
    if (!tokens || !cached || !offlineAllowed(cached.confirmedAt, Date.now()) || epoch !== this.epoch) return false;
    this.tokens = tokens; this.language = cached.session.organization.language;
    this.api.setOffline?.(true);
    this.set({ status: 'signedIn', session: cached.session, offline: { confirmedAt: cached.confirmedAt } });
    return true;
  }
  private reconnecting = false;
  /** Probe the server without leaving the screens: back online on success, still offline on a network failure. */
  reconnect = async () => {
    if (this.reconnecting || this.state.status !== 'signedIn' || !this.state.offline || !this.tokens) return;
    this.reconnecting = true; const epoch = this.epoch; const tokens = this.tokens;
    this.api.setOffline?.(false);
    try {
      const resolved = await this.resolve(tokens);
      if (epoch === this.epoch) this.enter(resolved);
    } catch (error) {
      if (epoch !== this.epoch) return;
      const failure = authError(error);
      if (failure.key === 'network' && this.state.status === 'signedIn' && this.state.offline) {
        if (offlineAllowed(this.state.offline.confirmedAt, Date.now())) this.api.setOffline?.(true);
        else this.set({ status: 'unavailable', error: failure });
        return;
      }
      await this.restore();
    } finally { this.reconnecting = false; }
  };
  restore = (): Promise<void> => {
    if (this.restoreTask) return this.restoreTask;
    const epoch = ++this.epoch;
    this.importReview=undefined;this.importCheckTicket=undefined;
    this.set({ status: 'restoring' });
    this.restoreTask = (async () => {
      try {
        if (this.mustClear) {
          await this.write(() => this.vault.clear());
          if (epoch !== this.epoch) return;
          this.mustClear = false;
          this.set({ status: 'signedOut' });
          return;
        }
        let tokens: Tokens | null;
        try { tokens = this.tokens ?? await this.vault.read(); } catch { throw new AuthFailure('storage'); }
        if (epoch !== this.epoch) return;
        if (!tokens) { this.set({ status: 'signedOut' }); return; }
        const resolved = await this.resolve(tokens);
        if (epoch !== this.epoch) return;
        this.tokens = tokens;
        this.enter(resolved);
      } catch (error) {
        if (epoch !== this.epoch) return;
        const failure = authError(error);
        if (failure.key === 'expired' || failure.key === 'unsupported' || failure.key === 'invalidResponse') {
          this.tokens = null;
          void this.local?.clearSession().catch(() => {});
          try { await this.write(() => this.vault.clear()); }
          catch { this.set({ status: 'unavailable', error: new AuthFailure('storage') }); return; }
          if (epoch === this.epoch) this.set({ status: 'signedOut' });
        } else if (failure.key === 'network' && await this.enterOffline(epoch)) return;
        else if (epoch === this.epoch) this.set({ status: 'unavailable', error: failure });
      }
    })().finally(() => { this.restoreTask = null; });
    return this.restoreTask;
  };
  async signIn(email: string, password: string, remember = false) {
    return this.authenticate(async () => this.api.login(credentialsSchema.parse({ email: email.trim(), password }), this.language), remember);
  }
  async signInGoogle(credential: string, remember = false) {
    return this.authenticate(() => this.api.google(credential, this.language), remember);
  }
  async verifyLogin(challenge:string,code:string,remember=false){
    return this.authenticate(()=>this.api.verifyLogin(challenge,code,this.language),remember);
  }
  private async authenticate(login: () => Promise<Tokens>, remember: boolean) {
    if (this.signingIn) return;
    this.signingIn = true;
    const epoch = ++this.epoch;
    this.importReview=undefined;this.importCheckTicket=undefined;
    let tokens: Tokens | null = null;
    try {
      tokens = await login();
      const resolved = await this.resolve(tokens);
      if (epoch !== this.epoch) { void this.api.logout(tokens, this.language).catch(() => {}); return; }
      await this.write(() => remember ? this.vault.save(tokens!) : this.vault.clear());
      if (epoch !== this.epoch) { void this.api.logout(tokens, this.language).catch(() => {}); return; }
      this.tokens = tokens;
      this.enter(resolved);
    } catch (error) {
      if (tokens) void this.api.logout(tokens, this.language).catch(() => {});
      throw authError(error);
    } finally { this.signingIn = false; }
  }
  async signOut() {
    const scope = this.snapshotScope();
    if (this.local) { void this.local.clearSession().catch(() => {}); if (scope) void this.local.clearScope(scope).catch(() => {}); }
    this.api.setOffline?.(false);
    ++this.epoch;
    this.importReview=undefined;this.importCheckTicket=undefined;
    const tokens = this.tokens;
    const language = this.language;
    const pushToken = this.pushToken;
    this.pushToken = null;
    this.tokens = null;
    this.mustClear = true;
    this.language = this.initialLanguage;
    // Clear local access first; remote revocation is best effort when offline.
    this.set({ status: 'restoring' });
    try {
      await this.write(() => this.vault.clear());
      this.mustClear = false;
      this.set({ status: 'signedOut' });
    } catch { this.set({ status: 'unavailable', error: new AuthFailure('storage') }); }
    // Stop pushes to this device before the session is revoked (both best effort offline).
    if (tokens) void (async () => {
      if (pushToken) await this.api.removePushDevice(tokens, language, pushToken).catch(() => {});
      await this.api.logout(tokens, language).catch(() => {});
    })();
  }
  async changePassword(password: string, confirmation: string) {
    const tokens = this.tokens;
    if (!tokens) throw new AuthFailure('expired');
    const epoch = this.epoch;
    try {
      await this.api.changePassword(tokens, password, confirmation, this.language);
      const resolved = await this.resolve(tokens);
      if (epoch === this.epoch) this.enter(resolved);
    } catch (error) {
      const failure = authError(error);
      if (failure.key === 'expired') await this.signOut();
      throw failure;
    }
  }
}
