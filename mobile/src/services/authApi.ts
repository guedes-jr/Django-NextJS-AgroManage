import {accountSecuritySchema} from '../features/security/accountSecurityContracts';
import type {PickedFile} from '../features/support/attachments';
import {createSavedCardEndpoints} from "./savedCards";
import {createPlanUsageEndpoints} from "./planUsage";
import { organizationSchema as orgSettingsSchema, organizationUpdateSchema, planInvoicesSchema, invoicePaymentSchema, priceSchema, couponSchema, type PaymentMethod, type OrganizationUpdate } from '../features/organization/contracts';
import { expirySchema, herdInventorySchema, lowStockSchema, dairyReportSchema, dairyReportQuerySchema, dairyCostsSchema, dairyReportTabs, type DairyReportTab, type DairyReportQuery, type DairyCosts } from '../features/reports/contracts';
import { cattleSaleListSchema, salePayload, type CattleSaleInput } from '../features/cattle/saleContracts';
import { createTeamEndpoints } from './teamApi';
import {worksheetCommandSchema,worksheetReceipt,worksheetRoute,worksheetSchema,type WorksheetCommand,type WorksheetRoute} from '../features/milk/dairyWorksheetContracts';
import { createOnboardingEndpoints } from './onboardingApi';
import { createPlatformEndpoints } from './platformApi';
import { createAssistantEndpoints } from './assistantApi';
import { createSupportEndpoints } from './supportApi';
import { createStructureEndpoints } from './structuresApi';
import { createQrEndpoints } from './qrApi';
import { createBackupEndpoints } from './backupApi';
import { createDocsEndpoints } from './docsApi';
import { createCropsEndpoints } from './cropsApi';
import { createFinanceEndpoints } from './financeApi';
import { semenSaleAmount, semenSaleBook, semenSaleCommand, semenSaleReceipt, type SemenSaleCommand } from '../features/swine/semenSales';
import { swineSales } from '../features/swine/sales';
import { laborCommandSchema, laborPageSchema, laborQuerySchema, laborRowSchema, laborTotal, type LaborCommand, type LaborQuery } from '../features/swine/labor';
import { dairySaleCommandSchema, dairySaleResultSchema, dairySalesPageSchema, type DairySaleCommand } from '../features/cattle/dairySales';
import { herdHistory, herdPage, herdQuery, reportQuery, reportResponse, type HerdQuery, type ReportQuery } from '../features/veterinary/consultation';
import { swineSaleAmount, swineTransitionInput, swineTransitionOptions, swineTransitionReceipt, swineTransitions, type SwineTransitionInput, type SwineTransitionKind } from '../features/swine/transitions';
import { dairyOverviewSchema } from '../features/cattle/dairyOverviewContracts';
import { parseSwineBatchHistoryPage, parseSwinePhasePage, parseSwineRecordDetail, swineBatchWeightCommandSchema, swineBatchWeightReceiptSchema, swineBirthDetailSchema, swineDiagnosisInputSchema, swineDiagnosisOptionsSchema, swineDiagnosisReceiptSchema, swineBirthInputSchema, swineBirthOptionsSchema, swineBirthReceiptSchema, swineMatingCommandSchema, swineMatingReceiptSchema, swinePhaseQuerySchema, swinePregnancyDetailSchema, type SwineBatchHistoryPage, type SwineBatchWeightCommand, type SwineBatchWeightReceipt, type SwineDiagnosisInput, type SwineDiagnosisOptions, type SwineDiagnosisReceipt, type SwineBirthInput, type SwineBirthOptions, type SwineBirthReceipt, type SwineMatingCommand, type SwineMatingReceipt, type SwinePhase, type SwinePhaseQuery, type SwineRecordDetail } from '../features/swine/contracts';
import {tankWriteCommandSchema,validateTankReceipt,type TankWriteCommand} from '../features/milk/tankWriteContracts';
import {tankFormOptionsSchema,tankFormRecordSchema,tankCommandSchema,tankFormPayload,type TankCommand} from '../features/milk/tankFormContracts';
import {tankQualityQuerySchema,tankQualitySchema,tankQualityPageSchema,ensureTankQualityScope,type TankQualityQuery} from '../features/milk/tankQualityContracts';
import {tankMovementQuerySchema,tankMovementSchema,tankMovementPageSchema,ensureTankMovementScope,type TankMovementQuery} from '../features/milk/tankMovementContracts';
import {tankQuerySchema,tankSchema,tankPageSchema,ensureTankScope,tankIsAtCapacity,type TankQuery} from '../features/milk/tankContracts';
import {costQuerySchema,costOptionsSchema,costReportSchema,costBatchPageSchema,validateCostScope,type CostQuery} from '../features/cattle/costContracts';
import {milkTrendQuerySchema,milkTrendOptionsSchema,milkTrendReportSchema,milkTrendAnimalPageSchema,validateMilkTrendScope,type MilkTrendQuery} from '../features/cattle/milkTrendContracts';
import {importReviewSchema,importReceiptSchema,importCheckSchema,validateImportReview,validateImportCheck,type ImportReview} from '../features/cattle/importConfirmationContracts';
import {importPreviewInputSchema,importPreviewSchema,type ImportPreviewInput} from '../features/cattle/importPreviewContracts';
import {protocolTemplateInputSchema,protocolTemplateReviewSchema,validateProtocolTemplate,type ProtocolTemplateInput,type ProtocolTemplateReview} from '../features/cattle/protocolTemplateContracts';
import {protocolMatingPageSchema,protocolSemenLotPageSchema,protocolSemenInputSchema,protocolSemenReviewSchema,protocolStockSchema,validateProtocolSemen,type ProtocolSemenInput,type ProtocolSemenReview} from '../features/cattle/protocolSemenContracts';
import {protocolExecutionScopeSchema,protocolExecutionOptionsSchema,protocolExecutionInputSchema,protocolExecutionReviewSchema,validateProtocolExecution,type ProtocolExecutionScope,type ProtocolExecutionInput,type ProtocolExecutionReview} from '../features/cattle/protocolExecutionContracts';
import {protocolStartOptionsSchema,protocolStartAnimalSchema,protocolStartInputSchema,protocolStartReviewSchema,validateProtocolStart,type ProtocolStartInput,type ProtocolStartReview} from '../features/cattle/protocolStartContracts';
import {protocolQuerySchema,protocolPageSchema,protocolRunPageSchema,protocolSchema,protocolRunDetailSchema,ensureProtocolScope,type ProtocolQuery} from '../features/cattle/protocolContracts';
import {classificationOptionsSchema,classificationTargetPageSchema,classificationInputSchema,classificationReviewSchema,validateClassificationReview,type ClassificationInput,type ClassificationReview} from '../features/cattle/classificationContracts';
import {occurrenceOptionsSchema,occurrenceMemberPageSchema,occurrenceTargetPageSchema,occurrenceInputSchema,occurrenceResolutionOptionsSchema,occurrenceResolutionInputSchema,type OccurrenceInput,type OccurrenceResolutionInput} from '../features/cattle/occurrenceContracts';
import {operationQuerySchema,operationSchema,operationPageSchema,ensureOperationScope,type CattleOperationQuery} from '../features/cattle/operationContracts';
import {transferOptionsSchema,transferDestinationPageSchema,transferInputSchema,transferReviewSchema,validateTransferReview,type TransferInput as GrazingTransferInput,type TransferReview as GrazingTransferReview} from '../features/cattle/grazingTransferContracts';
import {collectiveMedicationReviewSchema,ensureCollectiveMedicationReview,type CollectiveMedicationReview} from '../features/cattle/collectiveMedicationConfirmationContracts';
import {collectiveMedicationEditSchema,collectiveMedicationEditInputSchema,collectiveMedicationCancelInputSchema,type CollectiveMedicationEditInput,type CollectiveMedicationCancelInput,collectiveMedicationInputSchema,medicationTotal,type CollectiveMedicationInput} from '../features/cattle/collectiveMedicationContracts';
import {sanitaryReviewSchema,ensureSanitaryReview,type SanitaryReview} from '../features/cattle/sanitaryConfirmationContracts';
import {matchesProduction} from '../features/cattle/contracts';
import {sanitaryEditSchema,sanitaryEditInputSchema,sanitaryCancelInputSchema,type SanitaryEditInput,type SanitaryCancelInput,sanitaryOptionsSchema,sanitaryAnimalPageSchema,sanitaryInputSchema,type SanitaryInput} from '../features/cattle/sanitaryContracts';
import {followUpOptionsSchema,followUpPageSchema,followUpInputSchema,followUpReceiptSchema,type FollowUpInput} from '../features/cattle/followUpContracts';
import {castrationReviewSchema,ensureCastrationReview,type CastrationReview} from '../features/cattle/castrationConfirmationContracts';
import {castrationOptionsSchema,castrationAnimalPageSchema,castrationInputSchema,castrationEditSchema,castrationEditInputSchema,castrationCancelInputSchema,type CastrationInput,type CastrationEditInput,type CastrationCancelInput} from '../features/cattle/castrationContracts';
import {weighingReviewSchema,ensureWeighingReview,type WeighingReview} from '../features/cattle/weighingConfirmationContracts';
import {weighingOptionsSchema,weighingAnimalPageSchema,weighingInputSchema,weighingEditSchema,weighingEditInputSchema,weighingCancelInputSchema,type WeighingInput,type WeighingEditInput,type WeighingCancelInput} from '../features/cattle/weighingContracts';
import {managementQuerySchema,managementPageSchema,managementDetailSchema,managementParticipantPageSchema,ensureManagementScope,type ManagementQuery} from '../features/cattle/managementContracts';
import {pastureFormOptionsSchema,pastureFormRecordSchema,pastureCommandSchema,pasturePayload,type PastureCommand} from '../features/cattle/pastureFormContracts';
import {exitOptionsSchema,exitInputSchema,exitReviewSchema,validateExitReview,type ExitInput,type ExitReview} from '../features/cattle/grazingExitContracts';
import {entryScopeSchema,entryOptionsSchema,entryBatchPageSchema,entryInputSchema,entryReviewSchema,validateEntryReview,type EntryScope,type EntryInput,type EntryReview} from '../features/cattle/grazingEntryContracts';
import {grazingQuerySchema,grazingPageSchema,grazingSchema,ensureGrazingScope,type GrazingQuery} from '../features/cattle/grazingContracts';
import {pastureQuerySchema,pasturePageSchema,pastureSchema,ensurePastureScope,type PastureQuery} from '../features/cattle/pastureContracts';
import {birthOptionsSchema,birthInputSchema,birthReviewSchema,ensureBirthScope,validateBirthReview,type BirthInput,type BirthReview} from '../features/cattle/birthContracts';
import {matingOptionsSchema,matingSiresSchema,matingInputSchema,matingReviewSchema,ensureMatingScope,validateMatingReview,type MatingInput,type MatingReview} from '../features/cattle/matingContracts';
import {diagnosisOptionsSchema,diagnosisInputSchema,ensureDiagnosisScope,type DiagnosisInput} from '../features/cattle/diagnosisContracts';
import {dairyPendingSchema,dairyAlertPreferenceSchema,type DairyAlertPreference,dairySummarySchema,dairyKpisSchema,dairyRecordSchema,medicationLotSchema,dryOffInputSchema,ensureDairyRecord,dairyGoalSchema,saleInputSchema,cullInputSchema,dairyBatchSchema,dairyVaccinationInputSchema,type DairyVaccinationInput,type DairyPhase,type DryOffInput,type SaleInput,type CullInput} from '../features/cattle/dairyReproductionContracts';
import {reproductionQuerySchema,reproductionPageSchema,reproductionDetailSchema,ensureReproductionScope,type ReproductionQuery} from '../features/cattle/reproductionContracts';
import {medicationOptionsSchema,medicationLotsSchema,medicationInputSchema,medicationReviewSchema,validateMedicationReview,type MedicationInput,type MedicationReview} from '../features/clinic/medicationContracts';
import {healthOptionsSchema,healthInputSchema,type HealthInput} from '../features/clinic/healthContracts';
import {vaccinationQuerySchema,vaccinationTargetPage,vaccinePage,vaccinationOptionsSchema,vaccinationInputSchema,vaccinationReviewSchema,validateVaccinationReview,type VaccinationQuery,type VaccinationInput,type VaccinationReview} from '../features/clinic/vaccinationContracts';
import {clinicQuerySchema,clinicPageSchema,clinicDetailSchema,clinicAnimalPageSchema,clinicOptionsSchema,matchesClinic,type ClinicQuery} from '../features/clinic/contracts';
import {vetAttachmentListSchema,vetAttachmentSchema,vetFarms,vetClientCommand,vetClientSchema,vetSettlementCommand,vetSettlementReceipt,vetSettlementTotal,type VetClientCommand,type VetSettlementCommand,vetAnimalListSchema,vetBillingSchema,veterinaryMonthSchema,vetClientListSchema,vetHistoryListSchema,vetWorkspaceSchema} from '../features/veterinary/contracts';
import {vetInputLotsSchema,vetLookupSchema,vetRegisterResultSchema} from '../features/veterinary/launchContracts';
import {queuedCommandSchema,type QueuedCommand} from '../features/offline/commandContracts';
import {notificationSchema,notificationPageSchema,notificationQuerySchema,preferencesSchema,preferencesPatch,telegramConnectionSchema,type TelegramConnectionAction,type NotificationQuery,type PreferenceValues,type Preferences} from '../features/notifications/contracts';
import {feedingQuerySchema,feedingBatchPage,feedingProductPage,feedingFormulaPage,deliveryPage,feedingPayload,feedingReceiptSchema,type FeedingQuery,type FeedingCommand} from '../features/feeding/contracts';
import {formulaSchema,formulaPageSchema,productionSchema as feedProductionSchema,productionPageSchema,formulaPayload,productionPayload,previewSchema,type FormulaInput,type Formula,type ProductionInput} from '../features/feed/contracts';
import {launchPayload,launchPreviewSchema,launchOptionsSchema,type LaunchInput} from '../features/inventory/launchContracts';
import {movementQuerySchema,movementPageSchema,movementSchema,stockCountPayload,type MovementQuery,type StockCountInput} from '../features/inventory/movementContracts';
import {productPayload,supplierPayload,type InventoryCommand} from '../features/inventory/formContracts';
import {inventoryFormChoicesSchema,inventoryQuerySchema,itemPageSchema,lotSchema,lotPageSchema,alertPageSchema,supplierPageSchema,itemSchema,supplierSchema,summarySchema,choicesSchema,type InventoryQuery} from '../features/inventory/contracts';
import {batchPayload,transferInput,transferPreviewSchema,cattleOverviewSchema,type BatchInput,type TransferInput,type TransferPreview} from '../features/cattle/batchContracts';
import { milkSummarySchema,milkQuerySchema,milkCowPageSchema,milkRecordPageSchema,milkTotalPageSchema,milkRecordSchema,milkTotalSchema,milkCommandSchema,milkPayload,isPeriodMilkTotal,type MilkQuery,type MilkCommand,type MilkValues } from '../features/milk/contracts';
import { dairyFeedingCatalog,dairyFeedingCatalogQuerySchema,dairyFeedingCancellationSchema,dairyFeedingCommandSchema,dairyFeedingHistoryPage,dairyFeedingHistoryQuerySchema,validateDairyFeedingWriteReceipt,type DairyFeedingCatalogQuery,type DairyFeedHistoryFilters,type DairyFeedingWrite } from '../features/milk/dairyFeedingContracts';
import { cattleQuerySchema, productionSchema, ensureCattleScope, animalPageSchema, batchPageSchema, animalSchema, batchSchema, historyPageSchema, animalPayload, type AnimalInput, type WeightInput, type CattleQuery, type CattleKind, type Production } from '../features/cattle/contracts';
import { farmSchema, farmsSchema, profileSchema, parseSearch, searchQuerySchema, type SearchQuery } from '../features/workspace/contracts';
import {organizationContactSchema, type OrganizationContactDraft} from '../features/workspace/contracts';
import {userContactsSchema, type UserContact} from '../features/auth/contactContracts';
import { checklistSchema } from '../features/onboarding/gettingStartedContracts';
import { weeklySummarySchema } from '../features/reports/weeklySummaryContracts';
import { milkClosingSchema, monthSchema, type MilkClosingAction } from '../features/milk/closingContracts';
import { pushDeviceSchema, pushDevicesSchema, pushTokenSchema, type PushRegistration } from '../features/notifications/pushContracts';
import { agendaQuerySchema, agendaPageSchema, taskSchema, taskOptionsSchema, taskInputSchema, type TaskInput, type AgendaQuery } from '../features/agenda/contracts';
import { create, isAxiosError, type AxiosInstance } from 'axios';
import { z, ZodError } from 'zod';
import { dashboardSchema } from '../features/home/contracts';
import type { Language, MessageKey } from '../i18n/messages';
import { tokensSchema, userSchema, organizationSchema, registrationSchema, type Credentials, type Tokens, type Registration, type RegistrationField } from '../features/auth/contracts';

export class TankRecordUnconfirmed extends Error {}
export class DairyFeedingSaveUnconfirmed extends Error {}
export class WeighingConfirmationUnconfirmed extends Error {}
export class WeighingReviewChanged extends Error {}
export class CollectiveMedicationConfirmationUnconfirmed extends Error {}
export class SanitaryConfirmationUnconfirmed extends Error {}
export class CastrationConfirmationUnconfirmed extends Error {}
export class CollectiveMedicationReviewChanged extends Error {}
export class SanitaryReviewChanged extends Error {}
export class CastrationReviewChanged extends Error {}
export class FollowUpUnconfirmed extends Error {}
export class CollectiveMedicationCancellationUnconfirmed extends Error {}
export class SanitaryCancellationUnconfirmed extends Error {}
export class CastrationCancellationUnconfirmed extends Error {}
export class CollectiveMedicationSaveUnconfirmed extends Error {}
export class SanitarySaveUnconfirmed extends Error {}
export class CastrationSaveUnconfirmed extends Error {}
export class WeighingCancellationUnconfirmed extends Error {}
export class WeighingSaveUnconfirmed extends Error {}
export class SwineBatchWeightUnconfirmed extends Error {}
export class SwineMatingUnconfirmed extends Error {}
export class SwineDiagnosisUnconfirmed extends Error {}
export class SwineDiagnosisContextChanged extends Error {}
export class SwineBirthUnconfirmed extends Error {}
export class SwineTransitionUnconfirmed extends Error {}
/** Network failure or 5xx after sending a swine labor command: resend the same command to check it. */
export class SwineLaborUnconfirmed extends Error {}
export class SwineBirthContextChanged extends Error {}
export class WeighingContextChanged extends Error {}
export class TankSaveUnconfirmed extends Error {}
export class TankContextChanged extends Error {}
export class PastureSaveUnconfirmed extends Error {}
export class PastureContextChanged extends Error {}
export class ClassificationUnconfirmed extends Error {}
export class ClassificationChanged extends Error {}
export class CattleImportUnconfirmed extends Error {}
export class CattleImportChanged extends Error {}
export class ProtocolTemplateUnconfirmed extends Error {}
export class ProtocolTemplateChanged extends Error {}
export class ProtocolSemenUnconfirmed extends Error {}
export class ProtocolSemenChanged extends Error {}
export class ProtocolExecutionUnconfirmed extends Error {}
export class ProtocolExecutionChanged extends Error {}
export class ProtocolStartUnconfirmed extends Error {}
export class ProtocolStartChanged extends Error {}
export class CattleOccurrenceUnconfirmed extends Error {}
export class CattleOccurrenceResolutionUnconfirmed extends Error {}
export class CattleOccurrenceChanged extends Error {}
export class GrazingTransferUnconfirmed extends Error {}
export class GrazingTransferChanged extends Error {}
export class GrazingExitUnconfirmed extends Error {}
export class GrazingExitChanged extends Error {}
export class GrazingEntryUnconfirmed extends Error {}
export class GrazingEntryChanged extends Error {}
export class InventorySaveUnconfirmed extends Error {}
export class AuthFailure extends Error {
  constructor(public readonly key: MessageKey, public readonly detail?: string) { super(key); }
}
export class MfaChallenge extends AuthFailure {
  constructor(public readonly challenge: string) { super('invalidCredentials'); }
}
function loginTokens(data: unknown): Tokens {
  const challenge = z.object({challenge:z.string().min(1).max(512)}).safeParse(data);
  if (challenge.success) throw new MfaChallenge(challenge.data.challenge);
  return tokensSchema.parse(data);
}
export class MilkPeriodReadOnly extends AuthFailure { constructor(){super('unsupported');} }
export class RegistrationFailure extends AuthFailure {
  constructor(public readonly fields: Partial<Record<RegistrationField, string>>, detail?: string) { super('registrationFailed', detail); }
}
export function registrationError(error: unknown): AuthFailure {
  if (error instanceof RegistrationFailure) return error;
  if (isAxiosError(error) && error.response && [400, 409, 422].includes(error.response.status)) {
    const data = error.response.data;
    const detail = data?.error?.detail ?? data;
    const fields: Partial<Record<RegistrationField, string>> = {};
    for (const field of ['full_name', 'email', 'phone', 'phone_is_whatsapp', 'receive_system_alerts', 'password', 'password_confirm'] as const) {
      const value = detail?.[field];
      const message = typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : undefined;
      if (message) fields[field] = message.slice(0, 400);
    }
    const message = typeof detail?.detail === 'string' ? detail.detail
      : Array.isArray(detail?.non_field_errors) && typeof detail.non_field_errors[0] === 'string' ? detail.non_field_errors[0] : undefined;
    return new RegistrationFailure(fields, message?.slice(0, 400));
  }
  const failure = authError(error);
  if (failure.key === 'network') return new AuthFailure('registrationUnconfirmed');
  if (failure.key === 'invalidCredentials') return new AuthFailure('registrationFailed', failure.detail);
  return failure;
}
export function authError(error: unknown): AuthFailure {
  if (error instanceof AuthFailure) return error;
  if (error instanceof ZodError) return new AuthFailure('invalidResponse');
  if (isAxiosError(error)) {
    if (!error.response) return new AuthFailure('network');
    const { status, data } = error.response;
    if (status === 401) return new AuthFailure('expired');
    // Only expected client-facing validation messages, never raw 5xx bodies.
    const message = typeof data?.detail === 'string' ? data.detail
      : Array.isArray(data?.non_field_errors) && typeof data.non_field_errors[0] === 'string' ? data.non_field_errors[0] : undefined;
    if (status >= 400 && status < 500) return new AuthFailure('invalidCredentials', message?.slice(0, 400));
    if (status === 503 && data?.code === 'maintenance_mode') return new AuthFailure('server', message?.slice(0, 400));
    return new AuthFailure('server');
  }
  return new AuthFailure('server');
}
export function createAuthApi(baseURL: string | null, client?: AxiosInstance) {
  const http = client ?? create({ baseURL: baseURL ?? undefined, timeout: 15000, headers: { Accept: 'application/json' } });
  // Offline consultation: requests are refused before leaving the device. Writes therefore never end in an
  // "unknown result" state, and reads fail at once (saved results are served by the session controller).
  // The controller lifts this flag only while it probes the server to reconnect.
  let offline = false;
  // Synchronous: keeps axios dispatching in the same tick, as without interceptors.
  http.interceptors?.request.use(config => {
    if (offline) throw new AuthFailure('offline');
    return config;
  }, undefined, { synchronous: true });
  const options = (language: Language, access?: string) => {
    if (!baseURL) throw new AuthFailure('configuration');
    return { headers: { 'Accept-Language': language, ...(access ? { Authorization: `Bearer ${access}` } : {}) } };
  };
  return {
    setOffline(value: boolean) { offline = value; },
    ...createFinanceEndpoints(http,options),
    ...createCropsEndpoints(http,options),
    ...createStructureEndpoints(http,options),
    ...createQrEndpoints(http,options),
    ...createBackupEndpoints(http,options),
    ...createDocsEndpoints(http,options),
    ...createSupportEndpoints(http,options),
    ...createAssistantEndpoints(http,options),
    ...createTeamEndpoints(http,options),
    ...createOnboardingEndpoints(http,options),
    ...createSavedCardEndpoints(http,options),
    ...createPlanUsageEndpoints(http,options),
    ...createPlatformEndpoints(http,options),
    async invoicePayment(tokens:Tokens,language:Language,invoice:string,method:PaymentMethod){z.uuid().parse(invoice);return invoicePaymentSchema.parse((await http.get(`organizations/me/invoices/${invoice}/payment/`,{...options(language,tokens.access),params:{method}})).data);},
    async generateAdvanceInvoice(tokens:Tokens,language:Language){return z.object({id:z.string(),number:z.string(),total:z.string(),due_date:z.string()}).parse((await http.post('organizations/me/invoices/advance/',{},options(language,tokens.access))).data);},
    async planInvoices(tokens:Tokens,language:Language,signal?:AbortSignal){return planInvoicesSchema.parse((await http.get('organizations/me/invoices/',{...options(language,tokens.access),signal})).data);},
    async myOrganization(tokens:Tokens,language:Language,signal?:AbortSignal){return orgSettingsSchema.parse((await http.get('organizations/me/',{...options(language,tokens.access),signal})).data);},
    async redeemCoupon(tokens:Tokens,language:Language,code:string){return priceSchema.parse((await http.post('organizations/me/subscription/coupon/',{code:couponSchema.parse(code).toUpperCase()},options(language,tokens.access))).data);},
    async milkClosing(tokens:Tokens,language:Language,month:string,farm:string,signal?:AbortSignal){return milkClosingSchema.parse((await http.get('livestock/milk-closings/',{...options(language,tokens.access),params:{month:monthSchema.parse(month),farm:z.uuid().parse(farm)},signal})).data);},
    async openMilkClosing(tokens:Tokens,language:Language,month:string,farm:string){return milkClosingSchema.parse((await http.post('livestock/milk-closings/',{month:monthSchema.parse(month),farm:z.uuid().parse(farm)},options(language,tokens.access))).data);},
    async milkClosingAction(tokens:Tokens,language:Language,id:string,action:MilkClosingAction,body:Record<string,unknown>){return milkClosingSchema.parse((await http.post(`livestock/milk-closings/${z.uuid().parse(id)}/${action}/`,body,options(language,tokens.access))).data);},
    async planPurchase(tokens:Tokens,language:Language,item:string,expectedDate:string|null){const path=`inventory/items/${z.uuid().parse(item)}/compra-programada/`;if(expectedDate===null){await http.delete(path,options(language,tokens.access));return;}await http.post(path,{expected_date:z.iso.date().parse(expectedDate)},options(language,tokens.access));},
    async weeklySummary(tokens:Tokens,language:Language,farm?:string,signal?:AbortSignal){return weeklySummarySchema.parse((await http.get('reports/weekly-summary/',{...options(language,tokens.access),params:farm?{farm:z.uuid().parse(farm)}:{},signal})).data);},
    async gettingStarted(tokens:Tokens,language:Language,signal?:AbortSignal){return checklistSchema.parse((await http.get('organizations/me/getting-started/',{...options(language,tokens.access),signal})).data);},
    async updateGettingStarted(tokens:Tokens,language:Language,action:'postpone'|'resume'){return checklistSchema.parse((await http.post('organizations/me/getting-started/',{action:z.enum(['postpone','resume']).parse(action)},options(language,tokens.access))).data);},
    async finishOrganizationSetup(tokens:Tokens,language:Language,action:'save'|'later'){await http.post('organizations/me/setup/',{action:z.enum(['save','later']).parse(action)},options(language,tokens.access));},
    async updateOrganization(tokens:Tokens,language:Language,input:OrganizationUpdate){return orgSettingsSchema.parse((await http.patch('organizations/me/',organizationUpdateSchema.parse(input),options(language,tokens.access))).data);},
    async lowStockReport(tokens:Tokens,language:Language,signal?:AbortSignal){return lowStockSchema.parse((await http.get('reports/stock/low/',{...options(language,tokens.access),signal})).data);},
    async expiryReport(tokens:Tokens,language:Language,days:number,signal?:AbortSignal){return expirySchema.parse((await http.get('reports/stock/expiry/',{...options(language,tokens.access),params:{days},signal})).data);},
    async dairyReport(tokens:Tokens,language:Language,tab:DairyReportTab,query:DairyReportQuery,signal?:AbortSignal){
      const params=dairyReportQuerySchema.parse(query);
      const selected=z.enum(dairyReportTabs).parse(tab);
      const data=dairyReportSchema.parse((await http.get(`livestock/cattle/dairy-reports/${selected}/`,{...options(language,tokens.access),params,signal})).data);
      if(data.tab!==tab)throw Error('dairy report scope');return data;
    },
    async saveDairyCosts(tokens:Tokens,language:Language,farm:string|null,values:DairyCosts){
      const body=dairyCostsSchema.parse(values);
      return dairyCostsSchema.parse((await http.post('livestock/cattle/dairy-reports/custo/',{...Object.fromEntries(Object.entries(body).map(([key,value])=>[key,value.replace(',','.')])),farm:farm===null?null:z.uuid().parse(farm)},options(language,tokens.access))).data);
    },
    async herdInventoryReport(tokens:Tokens,language:Language,signal?:AbortSignal){return herdInventorySchema.parse((await http.get('reports/livestock/inventory/',{...options(language,tokens.access),params:{status:'active'},signal})).data);},
    async cattleSales(tokens:Tokens,language:Language,production:'beef'|'dairy',farm:string|undefined,signal?:AbortSignal){return cattleSaleListSchema.parse((await http.get('livestock/cattle/batches/sales/',{...options(language,tokens.access),params:{production,...(farm?{farm}:{})},signal})).data);},
    async dairySales(tokens:Tokens,language:Language,query:{farm?:string;search?:string;page:number},signal?:AbortSignal){return dairySalesPageSchema.parse((await http.get('livestock/cattle/dairy-sales/',{...options(language,tokens.access),params:{...(query.farm?{farm:query.farm}:{}),...(query.search?{search:query.search}:{}),page:query.page,page_size:20},signal})).data);},
    async sellDairyAnimals(tokens:Tokens,language:Language,command:DairySaleCommand){return dairySaleResultSchema.parse((await http.post('livestock/cattle/dairy-sales/',dairySaleCommandSchema.parse(command),options(language,tokens.access))).data);},
    async deleteDairySale(tokens:Tokens,language:Language,id:string){await http.delete(`livestock/cattle/dairy-sales/${z.uuid().parse(id)}/`,options(language,tokens.access));},
    async registerCattleSale(tokens:Tokens,language:Language,production:'beef'|'dairy',batch:string,input:CattleSaleInput){return (await http.post(`livestock/cattle/batches/${z.uuid().parse(batch)}/register-sale/`,salePayload(input),{...options(language,tokens.access),params:{production}})).data as unknown;},
    async vaccinationOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return vaccinationOptionsSchema.parse((await http.get('livestock/vaccinations/mobile-options/',{...options(language,tokens.access),signal})).data);},
    async vaccinationTargets(tokens:Tokens,language:Language,query:VaccinationQuery,signal?:AbortSignal){const q=vaccinationQuerySchema.parse(query);const data=vaccinationTargetPage.parse((await http.get('livestock/vaccinations/mobile-targets/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);if(data.results.some(r=>r.kind!==q.kind||q.target&&r.id!==q.target||q.farm&&r.farm!==q.farm||q.species&&r.species!==q.species))throw Error('vaccination target scope');return data;},
    async vaccinationVaccines(tokens:Tokens,language:Language,query:VaccinationQuery,signal?:AbortSignal){const q=vaccinationQuerySchema.parse(query);if(!q.species)throw Error('species required');return vaccinePage.parse((await http.get('livestock/vaccinations/mobile-vaccines/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);},
    async previewVaccination(tokens:Tokens,language:Language,input:VaccinationInput){const command=vaccinationInputSchema.parse(input);const response=await http.post('livestock/vaccinations/',command,{...options(language,tokens.access),params:{view:'mobile-preview'}});return validateVaccinationReview(vaccinationReviewSchema.parse(response.data),command);},
    async confirmVaccination(tokens:Tokens,language:Language,review:VaccinationReview){let response;try{response=await http.post('livestock/vaccinations/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-confirm'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new VaccinationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),inventory_quantity:z.string(),inventory_unit:z.string()}).safeParse(response.data);if(!result.success||result.data.inventory_quantity!==review.inventory_quantity||result.data.inventory_unit!==review.vaccine.unit)throw new VaccinationSaveUnconfirmed();return result.data;},
    async healthOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return healthOptionsSchema.parse((await http.get('livestock/health/records/mobile-options/',{...options(language,tokens.access),signal})).data);},
    async createHealthRecord(tokens:Tokens,language:Language,input:HealthInput,key?:string){const value=healthInputSchema.parse(input);const base=options(language,tokens.access);let response;try{response=await http.post('livestock/health/records/',value,{...base,params:{view:'mobile'},...(key?{headers:{...base.headers,'Idempotency-Key':z.uuid().parse(key)}}:{})});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new HealthSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid()}).strict().safeParse(response.data);if(!result.success)throw new HealthSaveUnconfirmed();return result.data;},
    async medicationOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return medicationOptionsSchema.parse((await http.get('livestock/cattle/managements/mobile-medication-options/',{...options(language,tokens.access),signal})).data);},
    async medicationLots(tokens:Tokens,language:Language,page:number,search:string,signal?:AbortSignal){z.number().int().min(1).parse(page);z.string().max(100).parse(search);return medicationLotsSchema.parse((await http.get('livestock/cattle/managements/mobile-medication-lots/',{...options(language,tokens.access),params:{page,page_size:20,search},signal})).data);},
    async previewMedication(tokens:Tokens,language:Language,input:MedicationInput){const command=medicationInputSchema.parse(input);const response=await http.post('livestock/cattle/managements/mobile-medication-preview/',command,options(language,tokens.access));return validateMedicationReview(medicationReviewSchema.parse(response.data),command);},
    async confirmMedication(tokens:Tokens,language:Language,review:MedicationReview){let response;try{response=await http.post('livestock/cattle/managements/mobile-medication-confirm/',{preview_token:review.preview_token},options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new MedicationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),management:z.uuid()}).strict().safeParse(response.data);if(!result.success)throw new MedicationSaveUnconfirmed();return result.data;},
    async vetWorkspace(tokens:Tokens,language:Language,signal?:AbortSignal){return vetWorkspaceSchema.parse((await http.get('veterinary/workspace/',{...options(language,tokens.access),signal})).data);},
    async vetAnimals(tokens:Tokens,language:Language,signal?:AbortSignal){return vetAnimalListSchema.parse((await http.get('veterinary/animals/',{...options(language,tokens.access),signal})).data);},
    async vetLookup(tokens:Tokens,language:Language,client:string,q:string,signal?:AbortSignal){return vetLookupSchema.parse((await http.get('veterinary/animals/lookup/',{...options(language,tokens.access),params:{client:z.uuid().parse(client),q:z.string().trim().min(1).max(60).parse(q)},signal})).data);},
    async vetAttachments(tokens:Tokens,language:Language,animal:string,signal?:AbortSignal){
      const id=z.uuid().parse(animal);
      const rows=vetAttachmentListSchema.parse((await http.get('veterinary/attachments/',{...options(language,tokens.access),params:{animal:id},signal})).data);
      if(rows.some(row=>row.animal!==id))throw new Error('vet attachment scope');
      return rows;
    },
    /** Multipart upload; the Idempotency-Key makes a resend of the same file return the first attachment. */
    async uploadVetAttachment(tokens:Tokens,language:Language,animal:string,file:PickedFile,key:string){
      const form=new FormData();
      form.append('file',{uri:file.uri,name:file.name,type:file.mimeType} as unknown as Blob);
      form.append('animal',z.uuid().parse(animal));
      const base=options(language,tokens.access);
      const response=await http.post('veterinary/attachments/',form,{headers:{...base.headers,'Content-Type':'multipart/form-data','Idempotency-Key':z.uuid().parse(key)},timeout:120000,transformRequest:data=>data});
      const row=vetAttachmentSchema.parse(response.data);
      if(row.animal!==animal)throw new Error('vet attachment scope');
      return row;
    },
    vetAttachmentRequest(tokens:Tokens,language:Language,id:string){return {url:http.getUri({url:`veterinary/attachments/${z.uuid().parse(id)}/file/`}),headers:options(language,tokens.access).headers};},
    async vetInputLots(tokens:Tokens,language:Language,signal?:AbortSignal){return vetInputLotsSchema.parse((await http.get('veterinary/input-lots/',{...options(language,tokens.access),signal})).data);},
    async vetRegister(tokens:Tokens,language:Language,payload:Record<string,unknown>,key?:string){
      let response;const base=options(language,tokens.access);
      // Idempotency-Key: the same launch sent again (offline queue, lost answer) returns the first result.
      try{response=await http.post('veterinary/procedures/',payload,key?{...base,headers:{...base.headers,'Idempotency-Key':z.uuid().parse(key)}}:base);}
      catch(error){
        if(isAxiosError(error)&&error.response&&error.response.status>=400&&error.response.status<500){
          if(error.response.status===401)throw new AuthFailure('expired');
          throw new VetSaveRejected(firstApiMessage(error.response.data)??'');
        }
        // No answer, timeout or server error: the procedure may have been saved.
        throw new VetSaveUnconfirmed();
      }
      const result=vetRegisterResultSchema.safeParse(response.data);
      if(!result.success)throw new VetSaveUnconfirmed();
      return result.data;
    },
    async vetHistory(tokens:Tokens,language:Language,animal:string,signal?:AbortSignal){return vetHistoryListSchema.parse((await http.get(`veterinary/animals/${z.uuid().parse(animal)}/history/`,{...options(language,tokens.access),signal})).data);},
    async vetHerd(tokens: Tokens, language: Language, input: HerdQuery, signal?: AbortSignal) {
      const params = herdQuery.parse(input);
      const result = herdPage.parse((await http.get('veterinary/herd/', { ...options(language, tokens.access), params, signal })).data);
      if (result.page !== params.page) throw new Error('herd page');
      return result;
    },
    async vetHerdHistory(tokens: Tokens, language: Language, id: string, signal?: AbortSignal) {
      const target = z.uuid().parse(id);
      const result = herdHistory.parse((await http.get(`veterinary/herd/${target}/`, { ...options(language, tokens.access), signal })).data);
      if (result.id !== target) throw new Error('herd identity');
      return result;
    },
    async vetReport(tokens: Tokens, language: Language, input: ReportQuery, signal?: AbortSignal) {
      return reportResponse.parse((await http.get('veterinary/report/', {
        ...options(language, tokens.access), params: { ...reportQuery.parse(input), view: 'mobile' }, signal,
      })).data);
    },
    async vetBilling(tokens: Tokens, language: Language, month: string, client?: string, signal?: AbortSignal) {
      const period = veterinaryMonthSchema.parse(month);
      const response = await http.get('veterinary/billing/', {
        ...options(language, tokens.access), signal,
        params: { month: period, view: 'mobile', ...(client ? { client: z.uuid().parse(client) } : {}) },
      });
      const result = vetBillingSchema.parse(response.data);
      if (result.month !== period || (client && !result.clients.some(row => row.id === client))) {
        throw new Error('veterinary billing context');
      }
      return result;
    },
    async vetFarms(tokens: Tokens, language: Language, signal?: AbortSignal) {
      return vetFarms.parse((await http.get('veterinary/farms/', { ...options(language, tokens.access), signal })).data);
    },
    async vetDeleteClient(tokens: Tokens, language: Language, id: string) {
      await http.delete(`veterinary/clients/${z.uuid().parse(id)}/`, options(language, tokens.access));
    },
    async vetSaveClient(tokens: Tokens, language: Language, input: VetClientCommand) {
      const command = vetClientCommand.parse(input);
      const response = await http.post('veterinary/clients/mobile-save/', command, options(language, tokens.access));
      const result = vetClientSchema.parse(response.data);
      if (result.id !== command.id || !result.updated_at || result.name !== command.name ||
          result.farm_name !== command.farm_name || result.phone !== command.phone ||
          result.farm !== command.farm || result.herd_purpose !== command.herd_purpose) throw new Error('veterinary client receipt');
      return result;
    },
    async vetSettle(tokens: Tokens, language: Language, input: VetSettlementCommand) {
      const command = vetSettlementCommand.parse(input);
      const response = await http.post('veterinary/billing/pay-all/', command, {
        ...options(language, tokens.access), params: { view: 'mobile' },
      });
      const receipt = vetSettlementReceipt.parse(response.data);
      if (receipt.count !== command.charges.length || receipt.total !== vetSettlementTotal(command.charges)) throw new Error('veterinary settlement receipt');
      return receipt;
    },
    async vetClients(tokens:Tokens,language:Language,signal?:AbortSignal){return vetClientListSchema.parse((await http.get('veterinary/clients/',{...options(language,tokens.access),params:{view:'mobile'},signal})).data);},
    async clinicOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return clinicOptionsSchema.parse((await http.get('livestock/clinical/records/mobile-options/',{...options(language,tokens.access),signal})).data);},
    async clinicPage(tokens:Tokens,language:Language,query:ClinicQuery,signal?:AbortSignal){const q=clinicQuerySchema.parse(query);const data=clinicPageSchema.parse((await http.get('livestock/clinical/records/mobile/',{...options(language,tokens.access),params:{...q,species:q.species||undefined,start:q.start||undefined,end:q.end||undefined,page_size:20},signal})).data);if(data.results.some(row=>!matchesClinic(row,q)))throw Error('clinic scope');return data;},
    async clinicDetail(tokens:Tokens,language:Language,id:string,query:ClinicQuery,signal?:AbortSignal){const q=clinicQuerySchema.parse(query);z.uuid().parse(id);const row=clinicDetailSchema.parse((await http.get(`livestock/clinical/records/${id}/mobile/`,{...options(language,tokens.access),params:{kind:q.kind,farm:q.farm,animal:q.animal,batch:q.batch,species:q.species||undefined},signal})).data);if(row.id!==id||!matchesClinic(row,q))throw Error('clinic scope');return row;},
    async clinicAnimals(tokens:Tokens,language:Language,query:ClinicQuery,signal?:AbortSignal){const q=clinicQuerySchema.parse(query);const data=clinicAnimalPageSchema.parse((await http.get('livestock/clinical/records/mobile-animals/',{...options(language,tokens.access),params:{page:q.page,page_size:20,farm:q.farm,animal:q.animal,species:q.species||undefined,search:q.search},signal})).data);if(data.results.some(row=>q.farm&&row.farm!==q.farm||q.animal&&row.id!==q.animal||q.species&&row.species!==q.species))throw Error('clinic animal scope');return data;},
    async notifications(tokens:Tokens,language:Language,query:NotificationQuery,signal?:AbortSignal){const q=notificationQuerySchema.parse(query);return notificationPageSchema.parse((await http.get('notifications/',{...options(language,tokens.access),params:{...q,status:q.status==='all'?undefined:q.status,category:q.category||undefined,page_size:20},signal})).data);},
    async notification(tokens:Tokens,language:Language,id:string,archived:boolean,signal?:AbortSignal){const row=notificationSchema.parse((await http.get(`notifications/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:{archived},signal})).data);if(row.id!==id||row.is_archived!==archived)throw Error('notification scope');return row;},
    async notificationCount(tokens:Tokens,language:Language,signal?:AbortSignal){return z.object({unread_count:z.number().int().nonnegative()}).parse((await http.get('notifications/unread-count/',{...options(language,tokens.access),signal})).data);},
    async changeNotification(tokens:Tokens,language:Language,id:string,archived:boolean,action:'read'|'archive'|'restore'){
      z.uuid().parse(id);z.enum(['read','archive','restore']).parse(action);const config={...options(language,tokens.access),params:{archived}};
      const response=action==='read'?await http.patch(`notifications/${id}/`,{is_read:true},config):await http.post(`notifications/${id}/${action==='restore'?'unarchive':'archive'}/`,{},config);
      const row=notificationSchema.parse(response.data);if(row.id!==id||action==='read'&&!row.is_read||action==='archive'&&!row.is_archived||action==='restore'&&row.is_archived)throw Error('notification state');return row;
    },
    async telegramConnection(tokens: Tokens, language: Language, signal?: AbortSignal) {
      const response = await http.get('notifications/telegram/connection/', {...options(language, tokens.access), signal});
      return telegramConnectionSchema.parse(response.data);
    },
    async updateTelegramConnection(tokens: Tokens, language: Language, action: TelegramConnectionAction) {
      const path = 'notifications/telegram/connection/';
      const config = options(language, tokens.access);
      const response = action === 'remove'
        ? await http.delete(path, config)
        : await http.post(action === 'confirm' ? path + 'confirm/' : path, undefined, config);
      return telegramConnectionSchema.parse(response.data);
    },
    async registerPushDevice(tokens:Tokens,language:Language,device:PushRegistration){
      return pushDeviceSchema.parse((await http.post('notifications/push-devices/',device,options(language,tokens.access))).data);
    },
    async pushDevices(tokens:Tokens,language:Language,signal?:AbortSignal){
      return pushDevicesSchema.parse((await http.get('notifications/push-devices/',{...options(language,tokens.access),signal})).data);
    },
    async removePushDeviceById(tokens:Tokens,language:Language,id:string){
      await http.delete(`notifications/push-devices/${z.uuid().parse(id)}/`,options(language,tokens.access));
    },
    async removePushDevice(tokens:Tokens,language:Language,token:string){
      await http.delete('notifications/push-devices/',{...options(language,tokens.access),data:{token:pushTokenSchema.parse(token)}});
    },
    async notificationPreferences(tokens:Tokens,language:Language,signal?:AbortSignal){return preferencesSchema.parse((await http.get('notifications/preferences/',{...options(language,tokens.access),signal})).data);},
    async saveNotificationPreferences(tokens:Tokens,language:Language,input:PreferenceValues,record:Preferences){
      const body=preferencesPatch(input,record);let response;try{response=await http.patch('notifications/preferences/',body,options(language,tokens.access));}
      catch(error){if(isAxiosError(error)&&(!error.response||error.response.status>=500))throw new NotificationSaveUnconfirmed();throw error;}
      const result=preferencesSchema.safeParse(response.data);if(!result.success||result.data.id!==record.id)throw new NotificationSaveUnconfirmed();return result.data;
    },
    async dailyFeeding(tokens:Tokens,language:Language,query:FeedingQuery,signal?:AbortSignal){
      const q=feedingQuerySchema.parse(query);const response=await http.get('livestock/cattle/daily-feeding/',{...options(language,tokens.access),params:{...q,view:'mobile',page_size:20},signal});
      if(q.resource==='batches'){const data=feedingBatchPage.parse(response.data);if(data.results.some(row=>(q.batch&&row.id!==q.batch)||(q.farm&&row.farm!==q.farm)||![q.production,'dual'].includes(row.production)))throw Error('feeding scope');return data;}
      if(q.resource==='deliveries'){const data=deliveryPage.parse(response.data);if(data.results.some(row=>row.batch!==q.batch))throw Error('delivery scope');return data;}
      return q.resource==='products'?feedingProductPage.parse(response.data):feedingFormulaPage.parse(response.data);
    },
    /** Queued routine (features/offline/commandOutbox.ts): the same POST with its Idempotency-Key, replayed safely. */
    async sendCommand(tokens:Tokens,language:Language,command:QueuedCommand){
      const input=queuedCommandSchema.parse(command);const base=options(language,tokens.access);
      if(input.path==='livestock/cattle/dairy-sales/'){
        const capability=await http.get('livestock/animals/registration-sync/',base);
        if(capability.data?.version!==1)throw new Error('registration sync unavailable');
      }
      const result=await http.post(input.path,input.body,{...base,params:input.params,headers:{...base.headers,'Idempotency-Key':input.key}});
      if(input.path==='livestock/cattle/dairy-sales/'&&result.headers['idempotency-key']!==input.key)throw new Error('unconfirmed dairy sale');
      if(input.path==='livestock/cattle/dairy-feeding/'&&
        (result.data?.saved!==true||result.data?.mode!=='feeding'||result.data?.request_key!==input.key||result.data?.farm!==input.body.farm))throw new Error('unconfirmed dairy feeding');
      return result.data as unknown;
    },
    async saveDailyFeeding(tokens:Tokens,language:Language,input:FeedingCommand){
      const command=feedingPayload(input);let response;
      try{response=await http.post('livestock/cattle/daily-feeding/',command,options(language,tokens.access));}
      catch(error){if(isAxiosError(error)&&(!error.response||error.response.status>=500))throw new FeedingSaveUnconfirmed();throw error;}
      const result=feedingReceiptSchema.safeParse(response.data);
      if(!result.success||result.data.date!==command.date||result.data.quantity_kg!==Number(command.quantity_kg).toFixed(2))throw new FeedingSaveUnconfirmed();return result.data;
    },
    async feedPage(tokens:Tokens,language:Language,kind:'formulas'|'producoes',page:number,search:string,signal?:AbortSignal){
      const path=z.enum(['formulas','producoes']).parse(kind);const number=z.number().int().min(1).max(100000).parse(page);
      const data=(await http.get(`inventory/${path}/mobile/`,{...options(language,tokens.access),params:{page:number,page_size:20,...(path==='formulas'?{search:z.string().max(100).parse(search)}:{})},signal})).data;
      return path==='formulas'?formulaPageSchema.parse(data):productionPageSchema.parse(data);
    },
    async correctFeedProduction(tokens: Tokens, language: Language, id: string, edit?: { formula: string; date: string; quantidade_teorica: string; quantidade_real: string }) {
      const target = z.uuid().parse(id);
      await http.post(`inventory/producoes/${target}/${edit ? 'correct' : 'cancel'}/`, edit ?? {}, options(language, tokens.access));
    },
    async feedDetail(tokens:Tokens,language:Language,kind:'formulas'|'producoes',id:string,signal?:AbortSignal){
      const path=z.enum(['formulas','producoes']).parse(kind);z.uuid().parse(id);
      const data=(await http.get(`inventory/${path}/${id}/mobile/`,{...options(language,tokens.access),signal})).data;
      const row=path==='formulas'?formulaSchema.parse(data):feedProductionSchema.parse(data);if(row.id!==id)throw Error('feed scope');return row;
    },
    async saveFeedFormula(tokens:Tokens,language:Language,input:FormulaInput,record?:Formula){
      let response;try{response=await http.post('inventory/formulas/mobile-save/',formulaPayload(input,record),options(language,tokens.access));}
      catch(error){if(isAxiosError(error)&&(!error.response||error.response.status>=500))throw new InventorySaveUnconfirmed();throw error;}
      const result=z.object({id:z.uuid()}).safeParse(response.data);if(!result.success)throw new InventorySaveUnconfirmed();return result.data;
    },
    async previewFeed(tokens:Tokens,language:Language,input:ProductionInput){return previewSchema.parse((await http.post('inventory/producoes/mobile-preview/',productionPayload(input),options(language,tokens.access))).data);},
    async confirmFeed(tokens:Tokens,language:Language,token:string){
      let response;try{response=await http.post('inventory/producoes/mobile-confirm/',{preview_token:z.string().min(1).max(60000).parse(token)},options(language,tokens.access));}
      catch(error){if(isAxiosError(error)&&(!error.response||error.response.status>=500))throw new InventorySaveUnconfirmed();throw error;}
      const result=z.object({id:z.uuid(),lote:z.uuid()}).safeParse(response.data);if(!result.success)throw new InventorySaveUnconfirmed();return result.data;
    },
    async stockLaunchOptions(tokens:Tokens,language:Language,signal?:AbortSignal){return launchOptionsSchema.parse((await http.get('inventory/movimentacoes/launch-options/',{...options(language,tokens.access),signal})).data);},
    async previewStockLaunch(tokens:Tokens,language:Language,input:LaunchInput){return launchPreviewSchema.parse((await http.post('inventory/movimentacoes/preview/',launchPayload(input),options(language,tokens.access))).data);},
    async confirmStockLaunch(tokens:Tokens,language:Language,token:string){let response;
      try{response=await http.post('inventory/movimentacoes/confirm/',{preview_token:z.string().min(1).max(20000).parse(token)},options(language,tokens.access));}
      catch(error){if(!isAxiosError(error)||!error.response||error.response.status>=500)throw new InventorySaveUnconfirmed();throw error;}
      try{return z.object({id:z.uuid(),lote:z.uuid(),payable:z.uuid().nullable()}).parse(response.data);}catch{throw new InventorySaveUnconfirmed();}
    },
    async inventoryMovements(tokens:Tokens,language:Language,query:MovementQuery,signal?:AbortSignal){const value=movementQuerySchema.parse(query);const data=movementPageSchema.parse((await http.get('inventory/movimentacoes/',{...options(language,tokens.access),params:{...value,view:'operational',page_size:20},signal})).data);if(data.results.some(r=>value.item&&r.item!==value.item||value.lote&&r.lote!==value.lote))throw Error('invalid movement scope');return data;},
    async inventoryMovement(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){const row=movementSchema.parse((await http.get(`inventory/movimentacoes/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:{view:'operational'},signal})).data);if(row.id!==id)throw Error('invalid movement');return row;},
    async inventoryLot(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){const row=lotSchema.parse((await http.get(`inventory/lotes/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:{view:'operational'},signal})).data);if(row.id!==id)throw Error('invalid lot');return row;},
    async countInventory(tokens:Tokens,language:Language,id:string,input:StockCountInput,unit:string){const body={...stockCountPayload(input),unidade_esperada:z.string().min(1).max(20).parse(unit)};let response;
      try{response=await http.post(`inventory/lotes/${z.uuid().parse(id)}/ajustar-estoque/`,body,{...options(language,tokens.access),params:{view:'receipt'}});}
      catch(error){if(!isAxiosError(error)||!error.response||error.response.status>=500)throw new InventorySaveUnconfirmed();throw error;}
      try{return z.object({id:z.uuid()}).parse(response.data);}catch{throw new InventorySaveUnconfirmed();}
    },
    async inventoryFormChoices(tokens:Tokens,language:Language,signal?:AbortSignal){return inventoryFormChoicesSchema.parse((await http.get('inventory/items/choices/',{...options(language,tokens.access),signal})).data);},
    async saveInventory(tokens:Tokens,language:Language,command:InventoryCommand){
      const resource=command.kind==='items'?'items':'fornecedores';const id=command.record?.id;
      const body=command.kind==='items'?productPayload(command.values,command.record):supplierPayload(command.values,command.record);
      let response;
      try{response=id?await http.patch(`inventory/${resource}/${z.uuid().parse(id)}/`,body,{...options(language,tokens.access),params:{view:'receipt'}}):await http.post(`inventory/${resource}/`,body,{...options(language,tokens.access),params:{view:'receipt'}});}
      catch(error){if(!isAxiosError(error)||!error.response||error.response.status>=500)throw new InventorySaveUnconfirmed();throw error;}
      try{const result=z.object({id:z.uuid()}).parse(response.data);if(id&&result.id!==id)throw Error('id');return result;}catch{throw new InventorySaveUnconfirmed();}
    },
    async inventorySummary(tokens:Tokens,language:Language,signal?:AbortSignal){return summarySchema.parse((await http.get('inventory/items/stats/',{...options(language,tokens.access),params:{view:'operational'},signal})).data);},
    async inventoryChoices(tokens:Tokens,language:Language,signal?:AbortSignal){return choicesSchema.parse((await http.get('inventory/items/choices/',{...options(language,tokens.access),signal})).data);},
    async inventoryPage(tokens:Tokens,language:Language,query:InventoryQuery,signal?:AbortSignal){
      const q=inventoryQuerySchema.parse(query);const path={items:'items',lots:'lotes',alerts:'alertas',suppliers:'fornecedores'}[q.kind];
      const params={page:q.page,page_size:20,...(q.kind==='items'?{view:'operational',search:q.search,...(q.category?{categoria:q.category}:{}),...(q.status!=='all'?{status:q.status}:{})}:q.kind==='lots'?{view:'operational',item:q.item}:q.kind==='suppliers'?{search:q.search}:{})};
      const data=(await http.get(`inventory/${path}/`,{...options(language,tokens.access),params,signal})).data;
      return q.kind==='items'?itemPageSchema.parse(data):q.kind==='lots'?(()=>{const result=lotPageSchema.parse(data);if(result.results.some(lot=>lot.item!==q.item))throw Error('invalid item scope');return result;})():q.kind==='alerts'?alertPageSchema.parse(data):supplierPageSchema.parse(data);
    },
    async inventoryDetail(tokens:Tokens,language:Language,kind:'items'|'suppliers',id:string,signal?:AbortSignal){
      const resource=z.enum(['items','suppliers']).parse(kind)==='items'?'items':'fornecedores';const data=(await http.get(`inventory/${resource}/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:kind==='items'?{view:'operational'}:{},signal})).data;
      const record=kind==='items'?itemSchema.parse(data):supplierSchema.parse(data);if(record.id!==id)throw Error('invalid record scope');return record;
    },
    async birthOptions(tokens:Tokens,language:Language,id:string,production:Production,farm:string,signal?:AbortSignal){z.uuid().parse(id);const data=birthOptionsSchema.parse((await http.get(`livestock/cattle/animals/${id}/mobile-birth/`,{...options(language,tokens.access),params:{production:productionSchema.parse(production),farm:z.uuid().parse(farm)},signal})).data);return ensureBirthScope(data,id,production,farm);},
    async previewBirth(tokens:Tokens,language:Language,id:string,production:Production,input:BirthInput){z.uuid().parse(id);const command=birthInputSchema.parse(input);const data=birthReviewSchema.parse((await http.post(`livestock/cattle/animals/${id}/record-birth/`,command,{...options(language,tokens.access),params:{view:'mobile-preview',production:productionSchema.parse(production),farm:command.expected_farm}})).data);return validateBirthReview(ensureBirthScope(data,id,production,command.expected_farm),command);},
    async confirmBirth(tokens:Tokens,language:Language,id:string,production:Production,review:BirthReview){let response;try{response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/record-birth/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-confirm',production:productionSchema.parse(production),farm:review.command.expected_farm}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new BirthSaveUnconfirmed();throw error;}const result=z.object({birth_id:z.uuid(),calf_id:z.uuid().nullable(),calf_purpose:z.enum(['beef','dairy','dual']).nullable()}).strict().safeParse(response.data);if(!result.success||review.command.outcome==='alive'&&(!result.data.calf_id||result.data.calf_purpose!==review.command.calf_purpose)||review.command.outcome==='stillborn'&&(result.data.calf_id!==null||result.data.calf_purpose!==null))throw new BirthSaveUnconfirmed();return result.data;},
    async dairyMatingSemenLots(tokens:Tokens,language:Language,date:string,page:number,signal?:AbortSignal,search=""){
      const response=await http.get('livestock/cattle/operations/stock-lots/',{
        ...options(language,tokens.access),params:{category:'semen',production:'dairy',date:z.iso.date().parse(date),page,page_size:10,search},signal,
      });
      return z.object({next:z.string().nullable(),previous:z.string().nullable(),results:z.array(z.object({
        id:z.uuid(),label:z.string(),unit:z.string(),balance:z.coerce.number(),
      }))}).parse(response.data);
    },
    async matingOptions(tokens:Tokens,language:Language,id:string,production:Production,farm:string,signal?:AbortSignal){z.uuid().parse(id);const data=matingOptionsSchema.parse((await http.get(`livestock/cattle/animals/${id}/mobile-mating/`,{...options(language,tokens.access),params:{production:productionSchema.parse(production),farm:z.uuid().parse(farm)},signal})).data);return ensureMatingScope(data,id,production,farm);},
    async matingSires(tokens:Tokens,language:Language,page:number,search:string,signal?:AbortSignal,production?:Production){return matingSiresSchema.parse((await http.get('livestock/cattle/animals/mobile-mating-sires/',{...options(language,tokens.access),params:{page:z.number().int().min(1).parse(page),page_size:20,search:z.string().max(100).parse(search),...(production?{production:productionSchema.parse(production)}:{})},signal})).data);},
    async previewMating(tokens:Tokens,language:Language,id:string,production:Production,input:MatingInput){z.uuid().parse(id);const command=matingInputSchema.parse(input);const data=matingReviewSchema.parse((await http.post(`livestock/cattle/animals/${id}/register-mating/`,command,{...options(language,tokens.access),params:{view:'mobile-preview',production:productionSchema.parse(production),farm:command.expected_farm}})).data);return validateMatingReview(ensureMatingScope(data,id,production,command.expected_farm),command);},
    async confirmMating(tokens:Tokens,language:Language,id:string,production:Production,review:MatingReview){let response;try{response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/register-mating/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-confirm',production:productionSchema.parse(production),farm:review.command.expected_farm}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new MatingSaveUnconfirmed();throw error;}const value=z.object({id:z.uuid(),animal:z.uuid(),status:z.literal('coberta'),expected_birth_date:z.iso.date()}).strict().safeParse(response.data);if(!value.success||value.data.animal!==id||value.data.expected_birth_date!==review.expected_birth_date)throw new MatingSaveUnconfirmed();return value.data;},
    async diagnosisOptions(tokens:Tokens,language:Language,id:string,production:Production,farm?:string,signal?:AbortSignal){z.uuid().parse(id);const data=diagnosisOptionsSchema.parse((await http.get(`livestock/cattle/animals/${id}/mobile-diagnosis/`,{...options(language,tokens.access),params:{production:productionSchema.parse(production),...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);return ensureDiagnosisScope(data,id,production,farm);},
    async saveDiagnosis(tokens:Tokens,language:Language,id:string,production:Production,input:DiagnosisInput){z.uuid().parse(id);const value=diagnosisInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/animals/${id}/diagnose-pregnancy/`,value,{...options(language,tokens.access),params:{view:'mobile',production:productionSchema.parse(production),farm:value.expected_farm}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new DiagnosisSaveUnconfirmed();throw error;}const result=z.object({animal:z.uuid(),mating:z.uuid(),result:z.enum(['positive','negative']),status:z.string().min(1)}).strict().safeParse(response.data);if(!result.success||result.data.animal!==id||result.data.mating!==value.expected_mating||result.data.result!==value.result||value.result==='positive'&&result.data.status!=='gestante')throw new DiagnosisSaveUnconfirmed();return result.data;},
    async grazingTransferOptions(tokens:Tokens,language:Language,id:string,scope:EntryScope,signal?:AbortSignal){z.uuid().parse(id);const value=entryScopeSchema.parse(scope),result=transferOptionsSchema.parse((await http.get(`livestock/cattle/grazings/${id}/mobile-transfer-options/`,{...options(language,tokens.access),params:value,signal})).data);ensureGrazingScope(result.occupation,value,id);return result;},
    async grazingTransferDestinations(tokens:Tokens,language:Language,id:string,scope:EntryScope,page:number,search:string,signal?:AbortSignal){z.uuid().parse(id);const value=entryScopeSchema.parse(scope);z.number().int().min(1).max(100000).parse(page);z.string().max(100).parse(search);const result=transferDestinationPageSchema.parse((await http.get(`livestock/cattle/grazings/${id}/mobile-transfer-destinations/`,{...options(language,tokens.access),params:{...value,page,search},signal})).data);if(result.results.some(row=>row.farm!==value.farm||row.id===value.pasture))throw Error('transfer destinations scope');return result;},
    async previewGrazingTransfer(tokens:Tokens,language:Language,id:string,input:GrazingTransferInput){z.uuid().parse(id);const value=transferInputSchema.parse(input),review=transferReviewSchema.parse((await http.post(`livestock/cattle/grazings/${id}/mobile-transfer-preview/`,value,options(language,tokens.access))).data);return validateTransferReview(review,value,id);},
    async confirmGrazingTransfer(tokens:Tokens,language:Language,id:string,review:GrazingTransferReview){z.uuid().parse(id);let response;try{response=await http.post(`livestock/cattle/grazings/${id}/mobile-transfer-confirm/`,{preview_token:review.preview_token},options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new GrazingTransferUnconfirmed();throw error;}const value=z.object({id:z.uuid(),source:z.uuid(),farm:z.uuid(),pasture:z.uuid(),batch:z.uuid(),entry_date:z.iso.date(),exit_date:z.iso.date()}).safeParse(response.data);if(!value.success||value.data.id===id||value.data.source!==id||value.data.farm!==review.command.farm||value.data.pasture!==review.command.destination||value.data.batch!==review.occupation.batch||value.data.entry_date!==review.command.date||value.data.exit_date!==review.command.date)throw new GrazingTransferUnconfirmed();return value.data;},
    async grazingExitOptions(tokens:Tokens,language:Language,id:string,scope:EntryScope,signal?:AbortSignal){z.uuid().parse(id);const q=entryScopeSchema.parse(scope);const result=exitOptionsSchema.parse((await http.get(`livestock/cattle/grazings/${id}/mobile-exit-options/`,{...options(language,tokens.access),params:q,signal})).data);ensureGrazingScope(result.occupation,q,id);return result;},
    async previewGrazingExit(tokens:Tokens,language:Language,id:string,input:ExitInput){z.uuid().parse(id);const value=exitInputSchema.parse(input);const result=exitReviewSchema.parse((await http.post(`livestock/cattle/grazings/${id}/close/`,value,{...options(language,tokens.access),params:{view:'mobile-preview'}})).data);return validateExitReview(result,value,id);},
    async confirmGrazingExit(tokens:Tokens,language:Language,id:string,review:ExitReview){z.uuid().parse(id);let response;try{response=await http.post(`livestock/cattle/grazings/${id}/close/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-confirm'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new GrazingExitUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),pasture:z.uuid(),batch:z.uuid(),exit_date:z.iso.date()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==review.command.farm||result.data.pasture!==review.command.pasture||result.data.batch!==review.occupation.batch||result.data.exit_date!==review.command.exit_date)throw new GrazingExitUnconfirmed();return result.data;},
    async grazingEntryOptions(tokens:Tokens,language:Language,scope:EntryScope,signal?:AbortSignal){const q=entryScopeSchema.parse(scope);const result=entryOptionsSchema.parse((await http.get('livestock/cattle/grazings/mobile-entry-options/',{...options(language,tokens.access),params:q,signal})).data);if(result.pasture.id!==q.pasture||result.pasture.farm!==q.farm)throw Error('entry scope');return result;},
    async grazingEntryBatches(tokens:Tokens,language:Language,scope:EntryScope,page:number,search:string,signal?:AbortSignal){const q=entryScopeSchema.parse(scope);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const result=entryBatchPageSchema.parse((await http.get('livestock/cattle/grazings/mobile-entry-batches/',{...options(language,tokens.access),params:{...q,page,search,page_size:20},signal})).data);if(result.results.some(row=>row.farm!==q.farm))throw Error('entry batch scope');return result;},
    async previewGrazingEntry(tokens:Tokens,language:Language,input:EntryInput){const value=entryInputSchema.parse(input);const result=entryReviewSchema.parse((await http.post('livestock/cattle/grazings/mobile-entry-preview/',value,options(language,tokens.access))).data);return validateEntryReview(result,value);},
    async confirmGrazingEntry(tokens:Tokens,language:Language,review:EntryReview){let response;try{response=await http.post('livestock/cattle/grazings/mobile-entry-confirm/',{preview_token:review.preview_token},options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new GrazingEntryUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),pasture:z.uuid(),batch:z.uuid(),entry_date:z.iso.date()}).safeParse(response.data);if(!result.success||result.data.farm!==review.command.farm||result.data.pasture!==review.command.pasture||result.data.batch!==review.command.batch||result.data.entry_date!==review.command.entry_date)throw new GrazingEntryUnconfirmed();return result.data;},
    async grazings(tokens:Tokens,language:Language,query:GrazingQuery,signal?:AbortSignal){const q=grazingQuerySchema.parse(query);const data=grazingPageSchema.parse((await http.get('livestock/cattle/grazings/mobile/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);data.results.forEach(row=>{ensureGrazingScope(row,q);if(q.state==='open'&&row.exit_date!==null||q.state==='closed'&&row.exit_date===null)throw Error('grazing state');});return data;},
    async grazing(tokens:Tokens,language:Language,id:string,query:GrazingQuery,signal?:AbortSignal){z.uuid().parse(id);const q=grazingQuerySchema.parse(query);return ensureGrazingScope(grazingSchema.parse((await http.get(`livestock/cattle/grazings/${id}/mobile/`,{...options(language,tokens.access),params:{farm:q.farm,pasture:q.pasture},signal})).data),q,id);},
    async pastureFormOptions(tokens:Tokens,language:Language,farm:string,signal?:AbortSignal){z.uuid().parse(farm);const result=pastureFormOptionsSchema.parse((await http.get('livestock/cattle/pastures/mobile-form-options/',{...options(language,tokens.access),params:{farm},signal})).data);if(result.farm.id!==farm)throw Error('pasture farm scope');return result;},
    async pastureFormRecord(tokens:Tokens,language:Language,id:string,farm:string,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);const result=pastureFormRecordSchema.parse((await http.get(`livestock/cattle/pastures/${id}/mobile-form/`,{...options(language,tokens.access),params:{farm},signal})).data);if(result.id!==id||result.farm!==farm)throw Error('pasture form scope');return result;},
    async savePasture(tokens:Tokens,language:Language,command:PastureCommand){const c=pastureCommandSchema.parse(command),config={...options(language,tokens.access),params:{view:'mobile'}};let response;try{response=c.mode==='create'?await http.post('livestock/cattle/pastures/',pasturePayload(c),config):await http.patch(`livestock/cattle/pastures/${c.id}/`,pasturePayload(c),config);}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new PastureSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),version:z.iso.datetime({offset:true})}).safeParse(response.data);if(!result.success||result.data.farm!==c.farm||c.mode==='edit'&&result.data.id!==c.id)throw new PastureSaveUnconfirmed();return result.data;},
    async reviewWeighing(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);return ensureWeighingReview(weighingReviewSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-weighing-review/`,{...options(language,tokens.access),params:{farm,production},signal})).data),id,farm,production);},
    async confirmWeighing(tokens:Tokens,language:Language,review:WeighingReview){let response;try{response=await http.post(`livestock/cattle/managements/${review.id}/confirm/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-weighing'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new WeighingConfirmationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('confirmed'),participant_count:z.number().int().positive(),confirmed_at:z.iso.datetime({offset:true})}).safeParse(response.data);if(!result.success||result.data.id!==review.id||result.data.farm!==review.farm||result.data.participant_count!==review.participant_count)throw new WeighingConfirmationUnconfirmed();return result.data;},
    async weighingEdit(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const result=weighingEditSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-weighing-edit/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.id!==id||result.farm.id!==farm||result.production!==production||result.values.entries.some(row=>row.animal.farm!==farm)||new Set(result.values.entries.map(row=>row.animal.id)).size!==result.values.entries.length)throw Error('weighing edit scope');return result;},
    async updateWeighing(tokens:Tokens,language:Language,id:string,input:WeighingEditInput){z.uuid().parse(id);const value=weighingEditInputSchema.parse(input);let response;try{response=await http.patch(`livestock/cattle/managements/${id}/`,value,{...options(language,tokens.access),params:{view:'mobile-weighing'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new WeighingSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('weighing'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new WeighingSaveUnconfirmed();return result.data;},
    async cancelWeighing(tokens:Tokens,language:Language,id:string,input:WeighingCancelInput){z.uuid().parse(id);const value=weighingCancelInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/managements/${id}/cancel/`,value,{...options(language,tokens.access),params:{view:'mobile-weighing'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new WeighingCancellationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('cancelled'),cancellation_reason:z.string()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.cancellation_reason!==value.reason)throw new WeighingCancellationUnconfirmed();return result.data;},
    async reviewCollectiveMedication(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);return ensureCollectiveMedicationReview(collectiveMedicationReviewSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-collective-medication-review/`,{...options(language,tokens.access),params:{farm,production},signal})).data),id,farm,production);},
    async confirmCollectiveMedication(tokens:Tokens,language:Language,review:CollectiveMedicationReview){let response;try{response=await http.post(`livestock/cattle/managements/${review.id}/confirm/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-collective-medication'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CollectiveMedicationConfirmationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('confirmed'),participant_count:z.number().int().positive(),confirmed_at:z.iso.datetime({offset:true})}).safeParse(response.data);if(!result.success||result.data.id!==review.id||result.data.farm!==review.farm||result.data.participant_count!==review.participant_count)throw new CollectiveMedicationConfirmationUnconfirmed();return result.data;},
    async reviewSanitary(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);return ensureSanitaryReview(sanitaryReviewSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-sanitary-review/`,{...options(language,tokens.access),params:{farm,production},signal})).data),id,farm,production);},
    async confirmSanitary(tokens:Tokens,language:Language,review:SanitaryReview){let response;try{response=await http.post(`livestock/cattle/managements/${review.id}/confirm/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-sanitary'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SanitaryConfirmationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('confirmed'),participant_count:z.number().int().positive(),confirmed_at:z.iso.datetime({offset:true})}).safeParse(response.data);if(!result.success||result.data.id!==review.id||result.data.farm!==review.farm||result.data.participant_count!==review.participant_count)throw new SanitaryConfirmationUnconfirmed();return result.data;},
    async reviewCastration(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);return ensureCastrationReview(castrationReviewSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-castration-review/`,{...options(language,tokens.access),params:{farm,production},signal})).data),id,farm,production);},
    async confirmCastration(tokens:Tokens,language:Language,review:CastrationReview){let response;try{response=await http.post(`livestock/cattle/managements/${review.id}/confirm/`,{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile-castration'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CastrationConfirmationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('confirmed'),participant_count:z.number().int().positive(),confirmed_at:z.iso.datetime({offset:true})}).safeParse(response.data);if(!result.success||result.data.id!==review.id||result.data.farm!==review.farm||result.data.participant_count!==review.participant_count)throw new CastrationConfirmationUnconfirmed();return result.data;},
    async followUpOptions(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const result=followUpOptionsSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-follow-up/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.record.id!==id||result.record.farm!==farm||result.production!==production)throw Error('follow-up scope');return result;},
    async followUpExecutions(tokens:Tokens,language:Language,id:string,farm:string,production:Production,search:string,page:number,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);z.string().max(100).parse(search);z.number().int().min(1).max(100000).parse(page);const result=followUpPageSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-follow-up-executions/`,{...options(language,tokens.access),params:{farm,production,search,page},signal})).data);if(result.results.some(row=>row.farm!==farm||row.id===id))throw Error('follow-up execution scope');return result;},
    async resolveFollowUp(tokens:Tokens,language:Language,id:string,input:FollowUpInput){z.uuid().parse(id);const value=followUpInputSchema.parse(input);if(value.execution===id)throw Error('follow-up self execution');let response;try{response=await http.post(`livestock/cattle/managements/${id}/resolve-follow-up/`,value,{...options(language,tokens.access),params:{view:'mobile-follow-up'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new FollowUpUnconfirmed();throw error;}const result=followUpReceiptSchema.safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.follow_up_status!==value.status||result.data.follow_up_note!==value.note||result.data.execution!==value.execution)throw new FollowUpUnconfirmed();return result.data;},
    async sanitaryOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const result=sanitaryOptionsSchema.parse((await http.get('livestock/cattle/managements/mobile-sanitary-options/',{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.farm.id!==farm||result.production!==production)throw Error('sanitary options scope');return result;},
    async sanitaryAnimals(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);z.string().max(100).parse(search);const result=sanitaryAnimalPageSchema.parse((await http.get('livestock/cattle/managements/mobile-sanitary-animals/',{...options(language,tokens.access),params:{farm,production,page,search},signal})).data);if(result.results.some(row=>row.farm!==farm||!matchesProduction(row.cattle_purpose,production)))throw Error('sanitary animal scope');return result;},
    async createCollectiveMedication(tokens:Tokens,language:Language,input:CollectiveMedicationInput){const value=collectiveMedicationInputSchema.parse(input),total=medicationTotal(value.quantity,value.entries.length);let response;try{response=await http.post('livestock/cattle/managements/mobile-collective-medication-drafts/',value,options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CollectiveMedicationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('sanitary'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive(),inventory_lot:z.uuid(),unit:z.string(),total_quantity:z.string()}).safeParse(response.data);if(!result.success||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length||result.data.inventory_lot!==value.inventory_lot||result.data.unit!==value.expected_unit||result.data.total_quantity!==total)throw new CollectiveMedicationSaveUnconfirmed();return result.data;},
    async createSanitary(tokens:Tokens,language:Language,input:SanitaryInput){const value=sanitaryInputSchema.parse(input);let response;try{response=await http.post('livestock/cattle/managements/mobile-sanitary-drafts/',value,options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SanitarySaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('sanitary'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new SanitarySaveUnconfirmed();return result.data;},
    async collectiveMedicationEdit(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const result=collectiveMedicationEditSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-collective-medication-edit/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.id!==id||result.farm.id!==farm||result.production!==production||result.entries.some(row=>row.farm!==farm)||new Set(result.entries.map(row=>row.id)).size!==result.entries.length)throw Error('collectiveMedication edit scope');return result;},
    async updateCollectiveMedication(tokens:Tokens,language:Language,id:string,input:CollectiveMedicationEditInput){const value=collectiveMedicationEditInputSchema.parse(input),total=medicationTotal(value.quantity,value.entries.length);let response;try{response=await http.patch(`livestock/cattle/managements/${z.uuid().parse(id)}/`,value,{...options(language,tokens.access),params:{view:'mobile-collective-medication'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CollectiveMedicationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('sanitary'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive(),inventory_lot:z.uuid(),unit:z.string(),total_quantity:z.string()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length||result.data.inventory_lot!==value.inventory_lot||result.data.unit!==value.expected_unit||result.data.total_quantity!==total)throw new CollectiveMedicationSaveUnconfirmed();return result.data;},
    async cancelCollectiveMedication(tokens:Tokens,language:Language,id:string,input:CollectiveMedicationCancelInput){z.uuid().parse(id);const value=collectiveMedicationCancelInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/managements/${id}/cancel/`,value,{...options(language,tokens.access),params:{view:'mobile-collective-medication'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CollectiveMedicationCancellationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('cancelled'),cancellation_reason:z.string()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.cancellation_reason!==value.reason)throw new CollectiveMedicationCancellationUnconfirmed();return result.data;},
    async sanitaryEdit(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const result=sanitaryEditSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-sanitary-edit/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.id!==id||result.farm.id!==farm||result.production!==production||result.entries.some(row=>row.farm!==farm)||new Set(result.entries.map(row=>row.id)).size!==result.entries.length)throw Error('sanitary edit scope');return result;},
    async updateSanitary(tokens:Tokens,language:Language,id:string,input:SanitaryEditInput){z.uuid().parse(id);const value=sanitaryEditInputSchema.parse(input);let response;try{response=await http.patch(`livestock/cattle/managements/${id}/`,value,{...options(language,tokens.access),params:{view:'mobile-sanitary'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SanitarySaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('sanitary'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new SanitarySaveUnconfirmed();return result.data;},
    async cancelSanitary(tokens:Tokens,language:Language,id:string,input:SanitaryCancelInput){z.uuid().parse(id);const value=sanitaryCancelInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/managements/${id}/cancel/`,value,{...options(language,tokens.access),params:{view:'mobile-sanitary'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SanitaryCancellationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('cancelled'),cancellation_reason:z.string()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.cancellation_reason!==value.reason)throw new SanitaryCancellationUnconfirmed();return result.data;},
    async castrationEdit(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const result=castrationEditSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-castration-edit/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.id!==id||result.farm.id!==farm||result.production!==production||result.entries.some(row=>row.farm!==farm)||new Set(result.entries.map(row=>row.id)).size!==result.entries.length)throw Error('castration edit scope');return result;},
    async updateCastration(tokens:Tokens,language:Language,id:string,input:CastrationEditInput){z.uuid().parse(id);const value=castrationEditInputSchema.parse(input);let response;try{response=await http.patch(`livestock/cattle/managements/${id}/`,value,{...options(language,tokens.access),params:{view:'mobile-castration'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CastrationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('castration'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new CastrationSaveUnconfirmed();return result.data;},
    async cancelCastration(tokens:Tokens,language:Language,id:string,input:CastrationCancelInput){z.uuid().parse(id);const value=castrationCancelInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/managements/${id}/cancel/`,value,{...options(language,tokens.access),params:{view:'mobile-castration'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CastrationCancellationUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),status:z.literal('cancelled'),cancellation_reason:z.string()}).safeParse(response.data);if(!result.success||result.data.id!==id||result.data.farm!==value.farm||result.data.cancellation_reason!==value.reason)throw new CastrationCancellationUnconfirmed();return result.data;},
    async castrationOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const result=castrationOptionsSchema.parse((await http.get('livestock/cattle/managements/mobile-castration-options/',{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.farm.id!==farm||result.production!==production)throw Error('castration scope');return result;},
    async castrationAnimals(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const result=castrationAnimalPageSchema.parse((await http.get('livestock/cattle/managements/mobile-castration-animals/',{...options(language,tokens.access),params:{farm,production,page,search,page_size:20},signal})).data);if(result.results.some(row=>row.farm!==farm||![production,'dual'].includes(row.cattle_purpose)))throw Error('castration animal scope');return result;},
    async createCastration(tokens:Tokens,language:Language,input:CastrationInput){const value=castrationInputSchema.parse(input);let response;try{response=await http.post('livestock/cattle/managements/mobile-castration-drafts/',value,options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CastrationSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('castration'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new CastrationSaveUnconfirmed();return result.data;},
    async weighingOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const result=weighingOptionsSchema.parse((await http.get('livestock/cattle/managements/mobile-weighing-options/',{...options(language,tokens.access),params:{farm,production},signal})).data);if(result.farm.id!==farm||result.production!==production)throw Error('weighing scope');return result;},
    async weighingAnimals(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const result=weighingAnimalPageSchema.parse((await http.get('livestock/cattle/managements/mobile-weighing-animals/',{...options(language,tokens.access),params:{farm,production,page,search,page_size:20},signal})).data);if(result.results.some(row=>row.farm!==farm||![production,'dual'].includes(row.cattle_purpose)))throw Error('weighing animal scope');return result;},
    async createWeighing(tokens:Tokens,language:Language,input:WeighingInput){const value=weighingInputSchema.parse(input);let response;try{response=await http.post('livestock/cattle/managements/mobile-weighing-drafts/',value,options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new WeighingSaveUnconfirmed();throw error;}const result=z.object({id:z.uuid(),farm:z.uuid(),kind:z.literal('weighing'),status:z.literal('draft'),date:z.iso.date(),participant_count:z.number().int().positive()}).safeParse(response.data);if(!result.success||result.data.farm!==value.farm||result.data.date!==value.date||result.data.participant_count!==value.entries.length)throw new WeighingSaveUnconfirmed();return result.data;},
    async classificationOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const value=classificationOptionsSchema.parse((await http.get('livestock/cattle/operations/classification-options/',{...options(language,tokens.access),params:{view:'mobile',farm,production},signal})).data);if(value.farm.id!==farm||value.production!==production)throw Error('classification scope');return value;},
    async classificationTargets(tokens:Tokens,language:Language,farm:string,production:Production,kind:'animals'|'batches',page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.enum(['animals','batches']).parse(kind);z.number().int().min(1).max(100000).parse(page);z.string().max(100).parse(search);const value=classificationTargetPageSchema.parse((await http.get('livestock/cattle/operations/classification-targets/',{...options(language,tokens.access),params:{view:'mobile',farm,production,target_kind:kind,page,search},signal})).data);if(value.results.some(row=>row.farm!==farm||row.kind!==kind||row.purpose!=='unknown'&&!matchesProduction(row.purpose,production)))throw Error('classification target scope');return value;},
    async previewClassification(tokens:Tokens,language:Language,input:ClassificationInput){const value=classificationInputSchema.parse(input),review=classificationReviewSchema.parse((await http.post('livestock/cattle/operations/classification-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateClassificationReview(review,value);},
    async confirmClassification(tokens:Tokens,language:Language,review:ClassificationReview){let response;try{response=await http.post('livestock/cattle/operations/classification-confirm/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new ClassificationUnconfirmed();throw error;}const value=z.object({id:z.uuid(),kind:z.enum(['animals','batches']),farm:z.uuid(),purpose:z.enum(['unknown','beef','dairy','dual']),changed_animals:z.number().int().nonnegative(),changed_batches:z.number().int().nonnegative(),date:z.iso.date()}).safeParse(response.data);if(!value.success||value.data.id!==review.target.id||value.data.kind!==review.target.kind||value.data.farm!==review.target.farm||value.data.purpose!==review.purpose||value.data.changed_animals!==review.changed_animals||value.data.changed_batches!==review.changed_batches||value.data.date!==review.date)throw new ClassificationUnconfirmed();return value.data;},
    async cattleOccurrenceOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const value=occurrenceOptionsSchema.parse((await http.get('livestock/cattle/operations/occurrence-options/',{...options(language,tokens.access),params:{view:'mobile',farm,production},signal})).data);if(value.farm.id!==farm||value.production!==production)throw Error('occurrence scope');return value;},
    async cattleOccurrenceMembers(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);z.string().max(100).parse(search);return occurrenceMemberPageSchema.parse((await http.get('livestock/cattle/operations/occurrence-members/',{...options(language,tokens.access),params:{view:'mobile',farm,production,page,search},signal})).data);},
    async cattleOccurrenceTargets(tokens:Tokens,language:Language,farm:string,production:Production,kind:'animals'|'batches',page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.enum(['animals','batches']).parse(kind);z.number().int().min(1).max(100000).parse(page);z.string().max(100).parse(search);const value=occurrenceTargetPageSchema.parse((await http.get('livestock/cattle/operations/occurrence-targets/',{...options(language,tokens.access),params:{view:'mobile',farm,production,target_kind:kind,page,search},signal})).data);if(value.results.some(row=>row.kind!==kind||row.farm!==farm||!matchesProduction(row.purpose,production)))throw Error('occurrence target scope');return value;},
    async createCattleOccurrence(tokens:Tokens,language:Language,input:OccurrenceInput){const value=occurrenceInputSchema.parse(input);let response;try{response=await http.post('livestock/cattle/operations/occurrences/',value,{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CattleOccurrenceUnconfirmed();throw error;}const receipt=z.object({id:z.uuid(),task:z.uuid(),farm:z.uuid()}).safeParse(response.data);if(!receipt.success||receipt.data.farm!==value.farm)throw new CattleOccurrenceUnconfirmed();return receipt.data;},
    async cattleOccurrenceResolutionOptions(tokens:Tokens,language:Language,id:string,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);productionSchema.parse(production);const value=occurrenceResolutionOptionsSchema.parse((await http.get(`livestock/cattle/operations/occurrences/${id}/mobile-resolve/`,{...options(language,tokens.access),params:{farm,production},signal})).data);if(value.record.id!==id||value.record.farm!==farm)throw Error('occurrence resolution scope');return value;},
    async resolveCattleOccurrence(tokens:Tokens,language:Language,id:string,input:OccurrenceResolutionInput,task:string){z.uuid().parse(id);z.uuid().parse(task);const value=occurrenceResolutionInputSchema.parse(input);let response;try{response=await http.post(`livestock/cattle/operations/occurrences/${id}/mobile-resolve/`,value,options(language,tokens.access));}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CattleOccurrenceResolutionUnconfirmed();throw error;}const receipt=z.object({id:z.uuid(),farm:z.uuid(),task:z.uuid(),status:z.literal('done'),resolved_at:z.iso.datetime({offset:true}),resolution:z.string()}).safeParse(response.data);if(!receipt.success||receipt.data.id!==id||receipt.data.farm!==value.farm||receipt.data.task!==task||receipt.data.resolution!==value.resolution)throw new CattleOccurrenceResolutionUnconfirmed();return receipt.data;},
    async cattleCostOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const r=costOptionsSchema.parse((await http.get('livestock/cattle/operations/cost-options/',{...options(language,tokens.access),params:{farm,production,view:'mobile'},signal})).data);if(r.farm.id!==farm||r.production!==production)throw Error('cost options scope');return r;},
    async cattleCostBatches(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const r=costBatchPageSchema.parse((await http.get('livestock/cattle/operations/cost-batches/',{...options(language,tokens.access),params:{farm,production,page,search,view:'mobile'},signal})).data);if(r.results.some(row=>row.farm!==farm||![production,'dual'].includes(row.purpose)))throw Error('cost batches scope');return r;},
    async cattleCosts(tokens:Tokens,language:Language,query:CostQuery,signal?:AbortSignal){const q=costQuerySchema.parse(query),r=costReportSchema.parse((await http.get('livestock/cattle/operations/costs/',{...options(language,tokens.access),params:{...q,view:'mobile'},signal})).data);return validateCostScope(r,q);},
    async tankProductionAvailable(tokens:Tokens,language:Language,tank:string,farm:string,date:string,signal?:AbortSignal){
      [tank,farm].forEach(v=>z.uuid().parse(v));const result=z.object({date:z.iso.date(),produced_usable:z.string().regex(/^\d+(?:\.\d+)?$/),allocated:z.string().regex(/^\d+(?:\.\d+)?$/),available:z.string().regex(/^-?\d+(?:\.\d+)?$/)}).parse((await http.get(`livestock/cattle/milk-tanks/${tank}/production-available/`,{...options(language,tokens.access),params:{farm,date:z.iso.date().parse(date)},signal})).data);if(result.date!==date)throw Error('production date');return result;
    },
    async saveTankRecord(tokens:Tokens,language:Language,input:TankWriteCommand){
      const c=tankWriteCommandSchema.parse(input),{mode,farm,...body}=c;
      const path=mode==='quality'?'milk-tank-quality':mode==='movement'?'milk-tank-movements':`milk-tank-movements/${c.mode==='cancel'?c.id:''}/cancel`;
      try{const result=await http.post(`livestock/cattle/${path}/`,mode==='cancel'?{reason:c.mode==='cancel'?c.reason:''}:body,{...options(language,tokens.access),params:{view:'mobile',farm,tank:c.tank}});return validateTankReceipt(c,result.data);}
      catch(error){if(isAxiosError(error)&&error.response&&[400,401,403,404,409,422].includes(error.response.status))throw error;throw new TankRecordUnconfirmed();}
    },
    async reconcileTankRecord(tokens:Tokens,language:Language,input:TankWriteCommand,signal?:AbortSignal){
      const c=tankWriteCommandSchema.parse(input);
      if(c.mode==='cancel')return validateTankReceipt(c,await this.milkTankMovement(tokens,language,c.id,c.tank,c.farm,signal));
      const path=c.mode==='quality'?'milk-tank-quality':'milk-tank-movements';
      return validateTankReceipt(c,(await http.get(`livestock/cattle/${path}/receipt/`,{...options(language,tokens.access),params:{view:'mobile',farm:c.farm,tank:c.tank,request_key:c.request_key},signal})).data);
    },
    async milkTankMovements(tokens:Tokens,language:Language,query:TankMovementQuery,signal?:AbortSignal){const q=tankMovementQuerySchema.parse(query);const r=tankMovementPageSchema.parse((await http.get('livestock/cattle/milk-tank-movements/',{...options(language,tokens.access),params:{view:'mobile',tank:q.tank,farm:q.farm,kind:q.kind==='all'?undefined:q.kind,date:q.date||undefined,page:q.page,page_size:20},signal})).data);r.results.forEach(row=>{ensureTankMovementScope(row,q);if(q.kind!=='all'&&row.kind!==q.kind||q.date&&row.date!==q.date)throw Error('tank movement filters');});return r;},
    async milkTankMovement(tokens:Tokens,language:Language,id:string,tank:string,farm:string,signal?:AbortSignal){[id,tank,farm].forEach(v=>z.uuid().parse(v));const r=tankMovementSchema.parse((await http.get(`livestock/cattle/milk-tank-movements/${id}/`,{...options(language,tokens.access),params:{view:'mobile',tank,farm},signal})).data);return ensureTankMovementScope(r,{tank,farm},id);},
    async milkTankQualities(tokens:Tokens,language:Language,query:TankQualityQuery,signal?:AbortSignal){const q=tankQualityQuerySchema.parse(query);const r=tankQualityPageSchema.parse((await http.get('livestock/cattle/milk-tank-quality/',{...options(language,tokens.access),params:{view:'mobile',tank:q.tank,farm:q.farm,date:q.date||undefined,page:q.page,page_size:20},signal})).data);r.results.forEach(row=>{ensureTankQualityScope(row,q);if(q.date&&row.date!==q.date)throw Error('tank quality date');});return r;},
    async milkTankAntibioticAlerts(tokens:Tokens,language:Language,signal?:AbortSignal){
      const {data}=await http.get('livestock/cattle/milk-tank-quality/',{
        ...options(language,tokens.access),params:{view:'mobile',antibiotic_alerts:true,page_size:5},signal,
      });
      const page=tankQualityPageSchema.parse(data);
      if(page.results.some(row=>row.antibiotics!=='positive')||new Set(page.results.map(row=>row.tank)).size!==page.results.length)throw Error('tank antibiotic alerts');
      return page;
    },
    async milkTankQuality(tokens:Tokens,language:Language,id:string,tank:string,farm:string,signal?:AbortSignal){[id,tank,farm].forEach(v=>z.uuid().parse(v));const r=tankQualitySchema.parse((await http.get(`livestock/cattle/milk-tank-quality/${id}/`,{...options(language,tokens.access),params:{view:'mobile',tank,farm},signal})).data);return ensureTankQualityScope(r,{tank,farm},id);},
    async tankFormOptions(tokens:Tokens,language:Language,farm:string,signal?:AbortSignal){z.uuid().parse(farm);const r=tankFormOptionsSchema.parse((await http.get('livestock/cattle/milk-tanks/form-options/',{...options(language,tokens.access),params:{farm},signal})).data);if(r.farm.id!==farm)throw Error('tank form farm');return r;},
    async tankFormRecord(tokens:Tokens,language:Language,id:string,farm:string,signal?:AbortSignal){[id,farm].forEach(v=>z.uuid().parse(v));const r=tankFormRecordSchema.parse((await http.get(`livestock/cattle/milk-tanks/${id}/form-record/`,{...options(language,tokens.access),params:{farm},signal})).data);return ensureTankScope(r,farm,id);},
    async saveTank(tokens:Tokens,language:Language,command:TankCommand){const c=tankCommandSchema.parse(command),config={...options(language,tokens.access),params:{view:'mobile'}};let response;try{response=c.mode==='create'?await http.post('livestock/cattle/milk-tanks/',tankFormPayload(c),config):await http.patch(`livestock/cattle/milk-tanks/${c.id}/`,tankFormPayload(c),config);}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new TankSaveUnconfirmed();throw error;}const r=tankFormRecordSchema.safeParse(response.data);if(!r.success||r.data.farm!==c.farm||c.mode==='edit'&&r.data.id!==c.id)throw new TankSaveUnconfirmed();return r.data;},
    async milkTanks(tokens:Tokens,language:Language,query:TankQuery,signal?:AbortSignal){const q=tankQuerySchema.parse(query);const r=tankPageSchema.parse((await http.get('livestock/cattle/milk-tanks/',{...options(language,tokens.access),params:{farm:q.farm,page:q.page,page_size:20,is_active:q.status==='all'?undefined:q.status==='active',...(q.atCapacity?{at_capacity:true}:{})},signal})).data);r.results.forEach(t=>{ensureTankScope(t,q.farm);if(q.status!=='all'&&t.is_active!==(q.status==='active'))throw Error('tank status');if(q.atCapacity&&!tankIsAtCapacity(t))throw Error('tank capacity');});return r;},
    async milkTank(tokens:Tokens,language:Language,id:string,farm:string,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);const r=tankSchema.parse((await http.get(`livestock/cattle/milk-tanks/${id}/`,{...options(language,tokens.access),params:{farm},signal})).data);return ensureTankScope(r,farm,id);},
    async milkTrendOptions(tokens:Tokens,language:Language,farm?:string,signal?:AbortSignal){if(farm)z.uuid().parse(farm);const r=milkTrendOptionsSchema.parse((await http.get('livestock/cattle/operations/milk-trend-options/',{...options(language,tokens.access),params:{view:'mobile',production:'dairy',farm},signal})).data);if((r.farm?.id??undefined)!==farm)throw Error('milk options scope');return r;},
    async milkTrendAnimals(tokens:Tokens,language:Language,query:MilkTrendQuery,page:number,search:string,signal?:AbortSignal){const q=milkTrendQuerySchema.parse(query);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const r=milkTrendAnimalPageSchema.parse((await http.get('livestock/cattle/operations/milk-trend-animals/',{...options(language,tokens.access),params:{...q,page,search,view:'mobile'},signal})).data);if(r.results.some(a=>q.farm&&a.farm!==q.farm))throw Error('milk choices farm');return r;},
    async milkTrends(tokens:Tokens,language:Language,query:MilkTrendQuery,signal?:AbortSignal){const q=milkTrendQuerySchema.parse(query),r=milkTrendReportSchema.parse((await http.get('livestock/cattle/operations/milk-trends/',{...options(language,tokens.access),params:{...q,view:'mobile'},signal})).data);return validateMilkTrendScope(r,q);},
    async reviewCattleImport(tokens:Tokens,language:Language,input:ImportPreviewInput){const value=importPreviewInputSchema.parse(input),r=importReviewSchema.parse((await http.post('livestock/cattle/operations/import-review/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateImportReview(r,value);},
    async confirmCattleImport(tokens:Tokens,language:Language,input:ImportPreviewInput,review:ImportReview){let response;try{response=await http.post('livestock/cattle/operations/import-confirm/',{csv:input.csv,preview_token:review.preview_token,accepted:true},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new CattleImportUnconfirmed();throw error;}const r=importReceiptSchema.safeParse(response.data);if(!r.success||r.data.farm!==input.farm||r.data.production!==input.production||r.data.count!==review.total||r.data.animals.some((a,i)=>a.identifier!==review.rows[i]?.data.identifier||a.purpose!==review.rows[i]?.data.cattle_purpose))throw new CattleImportUnconfirmed();return r.data;},
    async checkCattleImport(tokens:Tokens,language:Language,input:ImportPreviewInput,review:ImportReview){const r=importCheckSchema.parse((await http.post('livestock/cattle/operations/import-check/',{csv:input.csv,preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateImportCheck(r,review);},
    async previewCattleImport(tokens:Tokens,language:Language,input:ImportPreviewInput){const value=importPreviewInputSchema.parse(input),r=importPreviewSchema.parse((await http.post('livestock/cattle/operations/import-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);if(r.farm.id!==value.farm||r.production!==value.production)throw Error('import scope');return r;},
    async previewProtocolTemplate(tokens:Tokens,language:Language,input:ProtocolTemplateInput){const value=protocolTemplateInputSchema.parse(input),review=protocolTemplateReviewSchema.parse((await http.post('livestock/cattle/operations/protocol-template-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateProtocolTemplate(review,value);},
    async confirmProtocolTemplate(tokens:Tokens,language:Language,review:ProtocolTemplateReview){let response;try{response=await http.post('livestock/cattle/operations/protocol-template-confirm/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new ProtocolTemplateUnconfirmed();throw error;}const r=protocolSchema.safeParse(response.data);if(!r.success||r.data.name!==review.name||r.data.version!==review.version||JSON.stringify(r.data.steps)!==JSON.stringify(review.steps))throw new ProtocolTemplateUnconfirmed();return r.data;},
    async protocolSemenMatings(tokens:Tokens,language:Language,scope:ProtocolExecutionScope,date:string,page:number,signal?:AbortSignal){protocolExecutionScopeSchema.parse(scope);z.iso.date().parse(date);z.number().int().min(1).max(100000).parse(page);const r=protocolMatingPageSchema.parse((await http.get('livestock/cattle/operations/protocol-semen-matings/',{...options(language,tokens.access),params:{...scope,date,page,view:'mobile'},signal})).data);if(r.results.some(row=>row.date!==date))throw Error('mating date');return r;},
    async protocolSemenLots(tokens:Tokens,language:Language,scope:ProtocolExecutionScope,date:string,page:number,search:string,signal?:AbortSignal){protocolExecutionScopeSchema.parse(scope);z.iso.date().parse(date);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const r=protocolSemenLotPageSchema.parse((await http.get('livestock/cattle/operations/protocol-semen-lots/',{...options(language,tokens.access),params:{...scope,date,page,search,view:'mobile'},signal})).data);if(r.results.some(row=>Number(row.balance)<=0||row.expiry&&row.expiry<date))throw Error('semen lot');return r;},
    async previewProtocolSemen(tokens:Tokens,language:Language,input:ProtocolSemenInput){const value=protocolSemenInputSchema.parse(input),review=protocolSemenReviewSchema.parse((await http.post('livestock/cattle/operations/protocol-semen-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateProtocolSemen(review,value);},
    async confirmProtocolSemen(tokens:Tokens,language:Language,review:ProtocolSemenReview){let response;try{response=await http.post('livestock/cattle/operations/protocol-semen-confirm/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new ProtocolSemenUnconfirmed();throw error;}const r=z.object({id:z.uuid(),run:z.uuid(),farm:z.uuid(),executed_date:z.iso.date(),notes:z.string(),mating:z.uuid(),stock:protocolStockSchema.nullable(),status:z.literal('done')}).safeParse(response.data);if(!r.success||r.data.id!==review.step||r.data.run!==review.run||r.data.farm!==review.farm||r.data.executed_date!==review.command.date||r.data.notes!==review.command.notes||r.data.mating!==review.mating.id||JSON.stringify(r.data.stock)!==JSON.stringify(review.stock))throw new ProtocolSemenUnconfirmed();return r.data;},
    async protocolExecutionOptions(tokens:Tokens,language:Language,scope:ProtocolExecutionScope,signal?:AbortSignal){const value=protocolExecutionScopeSchema.parse(scope),result=protocolExecutionOptionsSchema.parse((await http.get('livestock/cattle/operations/protocol-execution-options/',{...options(language,tokens.access),params:{...value,view:'mobile'},signal})).data);if(result.step!==value.step||result.farm!==value.farm||result.production!==value.production)throw Error('execution scope');return result;},
    async previewProtocolExecution(tokens:Tokens,language:Language,input:ProtocolExecutionInput){const value=protocolExecutionInputSchema.parse(input),review=protocolExecutionReviewSchema.parse((await http.post('livestock/cattle/operations/protocol-execution-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateProtocolExecution(review,value);},
    async confirmProtocolExecution(tokens:Tokens,language:Language,review:ProtocolExecutionReview){let response;try{response=await http.post('livestock/cattle/operations/protocol-execution-confirm/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new ProtocolExecutionUnconfirmed();throw error;}const r=z.object({id:z.uuid(),run:z.uuid(),farm:z.uuid(),executed_date:z.iso.date(),notes:z.string(),documentary:z.literal(true),status:z.literal('done')}).safeParse(response.data);if(!r.success||r.data.id!==review.step||r.data.run!==review.run||r.data.farm!==review.farm||r.data.executed_date!==review.command.date||r.data.notes!==review.command.notes)throw new ProtocolExecutionUnconfirmed();return r.data;},
    async protocolStartOptions(tokens:Tokens,language:Language,farm:string,production:Production,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);const value=protocolStartOptionsSchema.parse((await http.get('livestock/cattle/operations/protocol-start-options/',{...options(language,tokens.access),params:{view:'mobile',farm,production},signal})).data);if(value.farm.id!==farm||value.production!==production)throw Error('protocol scope');return value;},
    async protocolStartAnimals(tokens:Tokens,language:Language,farm:string,production:Production,page:number,search:string,signal?:AbortSignal){z.uuid().parse(farm);productionSchema.parse(production);z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const value=z.object({count:z.number().int().nonnegative(),next:z.string().nullable(),previous:z.string().nullable(),results:z.array(protocolStartAnimalSchema)}).parse((await http.get('livestock/cattle/operations/protocol-start-animals/',{...options(language,tokens.access),params:{view:'mobile',farm,production,page,search},signal})).data);if(value.results.some(row=>row.farm!==farm||!matchesProduction(row.purpose,production)))throw Error('protocol animal scope');return value;},
    async previewProtocolStart(tokens:Tokens,language:Language,input:ProtocolStartInput){const value=protocolStartInputSchema.parse(input),review=protocolStartReviewSchema.parse((await http.post('livestock/cattle/operations/protocol-start-preview/',value,{...options(language,tokens.access),params:{view:'mobile'}})).data);return validateProtocolStart(review,value);},
    async confirmProtocolStart(tokens:Tokens,language:Language,review:ProtocolStartReview){let response;try{response=await http.post('livestock/cattle/operations/protocol-start-confirm/',{preview_token:review.preview_token},{...options(language,tokens.access),params:{view:'mobile'}});}catch(error){if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new ProtocolStartUnconfirmed();throw error;}const r=z.object({id:z.uuid(),farm:z.uuid(),animal:z.uuid(),protocol:z.uuid(),start_date:z.iso.date(),steps:z.number().int().min(1).max(30),request_key:z.uuid()}).safeParse(response.data);if(!r.success||r.data.farm!==review.farm.id||r.data.animal!==review.animal.id||r.data.protocol!==review.protocol.id||r.data.start_date!==review.start_date||r.data.steps!==review.steps.length||r.data.request_key!==review.command.request_key)throw new ProtocolStartUnconfirmed();return r.data;},
    async cattleProtocols(tokens:Tokens,language:Language,query:ProtocolQuery,signal?:AbortSignal){const {kind,...params}=protocolQuerySchema.parse(query),raw=(await http.get(`livestock/cattle/operations/${kind}/`,{...options(language,tokens.access),params:{...params,view:'mobile'},signal})).data;if(kind==='protocols')return protocolPageSchema.parse(raw);const result=protocolRunPageSchema.parse(raw);result.results.forEach(row=>ensureProtocolScope(row,query));return result;},
    async cattleProtocol(tokens:Tokens,language:Language,id:string,query:ProtocolQuery,signal?:AbortSignal){z.uuid().parse(id);const {kind,...params}=protocolQuerySchema.parse(query),raw=(await http.get(`livestock/cattle/operations/${kind}/${id}/mobile/`,{...options(language,tokens.access),params,signal})).data;if(kind==='protocols'){const result=protocolSchema.parse(raw);if(result.id!==id)throw Error('protocol identity');return result;}const result=protocolRunDetailSchema.parse(raw);ensureProtocolScope(result,query,id);return result;},
    async cattleOperations(tokens:Tokens,language:Language,query:CattleOperationQuery,signal?:AbortSignal){const q=operationQuerySchema.parse(query),{tab,...params}=q,result=operationPageSchema.parse((await http.get(`livestock/cattle/operations/${tab}/`,{...options(language,tokens.access),params:{...params,view:'mobile'},signal})).data);result.results.forEach(row=>ensureOperationScope(row,q));return result;},
    async cattleOperation(tokens:Tokens,language:Language,id:string,query:CattleOperationQuery,signal?:AbortSignal){z.uuid().parse(id);const q=operationQuerySchema.parse(query),{tab,...params}=q,result=operationSchema.parse((await http.get(`livestock/cattle/operations/${tab}/${id}/mobile/`,{...options(language,tokens.access),params,signal})).data);return ensureOperationScope(result,q,id);},
    async managements(tokens:Tokens,language:Language,query:ManagementQuery,signal?:AbortSignal){const q=managementQuerySchema.parse(query);const result=managementPageSchema.parse((await http.get('livestock/cattle/managements/mobile/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);result.results.forEach(row=>{ensureManagementScope(row,q.farm);if(q.kind!=='all'&&row.kind!==q.kind||q.status!=='all'&&row.status!==q.status)throw Error('management filters');});return result;},
    async management(tokens:Tokens,language:Language,id:string,query:ManagementQuery,signal?:AbortSignal){z.uuid().parse(id);const q=managementQuerySchema.parse(query);return ensureManagementScope(managementDetailSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile/`,{...options(language,tokens.access),params:{production:q.production,farm:q.farm},signal})).data),q.farm,id);},
    async managementParticipants(tokens:Tokens,language:Language,id:string,query:ManagementQuery,farm:string,page:number,search:string,signal?:AbortSignal){z.uuid().parse(id);z.uuid().parse(farm);const q=managementQuerySchema.parse(query);if(q.farm&&q.farm!==farm)throw Error('participant farm scope');z.number().int().min(1).max(100000).parse(page);search=z.string().trim().max(100).parse(search);const result=managementParticipantPageSchema.parse((await http.get(`livestock/cattle/managements/${id}/mobile-participants/`,{...options(language,tokens.access),params:{production:q.production,farm,page,page_size:20,participant_search:search},signal})).data);if(result.results.some(row=>row.farm!==farm))throw Error('management participant scope');return result;},
    async pastures(tokens:Tokens,language:Language,query:PastureQuery,signal?:AbortSignal){const q=pastureQuerySchema.parse(query);const data=pasturePageSchema.parse((await http.get('livestock/cattle/pastures/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);data.results.forEach(row=>ensurePastureScope(row,q.farm));return data;},
    async pasture(tokens:Tokens,language:Language,id:string,farm?:string,signal?:AbortSignal){z.uuid().parse(id);if(farm)z.uuid().parse(farm);return ensurePastureScope(pastureSchema.parse((await http.get(`livestock/cattle/pastures/${id}/`,{...options(language,tokens.access),params:{farm},signal})).data),farm,id);},
    async dairyReproductionAgenda(tokens:Tokens,language:Language,farm:string|undefined,period:'overdue'|'next_45_days',signal?:AbortSignal,page=1) {
      const response = await http.get('livestock/cattle/agenda/', {
        ...options(language,tokens.access), params:{production:'dairy',kind:'reproduction',farm,period,page_size:4,page}, signal,
      });
      return z.object({count:z.number(),next:z.string().nullable(),previous:z.string().nullable(),results:z.array(z.object({
        id:z.string(), date:z.iso.date(), kind:z.enum(['birth','diagnosis','dry_off','protocol']),
        animal:z.uuid(), farm:z.uuid(), farm_name:z.string(), title:z.string(), protocol_run:z.uuid().optional(),
      }).refine(event=>event.kind!=='protocol'||!!event.protocol_run))}).parse(response.data);
    },
    async dairyReproductionStockAlerts(tokens:Tokens,language:Language,signal?:AbortSignal,scope:'dairy-reproduction'|'dairy-operations'='dairy-reproduction') {
      const response=await http.get('inventory/items/',{
        ...options(language,tokens.access),params:{view:'operational',scope,status:'baixo',page_size:5},signal,
      });
      return z.object({count:z.number(),results:z.array(z.object({
        id:z.uuid(),nome:z.string(),estoque_atual:z.coerce.number(),estoque_minimo:z.coerce.number(),unidade_display:z.string(),
      }))}).parse(response.data);
    },
    async dairyReproductionPending(tokens:Tokens,language:Language,signal?:AbortSignal){
      const {data}=await http.get('livestock/cattle/dairy-reproduction/pending/',{
        ...options(language,tokens.access),params:{production:'dairy',home:true,page:1,page_size:5},signal,
      });
      return dairyPendingSchema.parse(data);
    },
    async dairySanitaryAlerts(tokens:Tokens,language:Language,signal?:AbortSignal){
      const {data}=await http.get('livestock/cattle/agenda/',{
        ...options(language,tokens.access),params:{production:'dairy',kind:'sanitary',period:'attention',page_size:5},signal,
      });
      return z.object({
        count:z.number().int().nonnegative(),
        results:z.array(z.object({
          id:z.string(),source_id:z.uuid(),title:z.string(),farm:z.uuid(),farm_name:z.string(),date:z.iso.date(),
          kind:z.literal('sanitary'),period:z.enum(['overdue','today','upcoming']),
        })).max(5),
      }).parse(data);
    },
    async dairyAlertPreference(tokens:Tokens,language:Language,animal:string,values:DairyAlertPreference){
      const input=dairyAlertPreferenceSchema.parse(values);
      const {data}=await http.post(`livestock/cattle/dairy-reproduction/alert-preference/${z.uuid().parse(animal)}/`,input,{
        ...options(language,tokens.access),params:{production:'dairy'},
      });
      const result=dairyAlertPreferenceSchema.pick({action:true,alert_key:true}).parse(data);
      if(result.action!==input.action||result.alert_key!==input.alert_key)throw Error('dairy alert preference');
      return result;
    },
    async dairyReproductionSummary(tokens:Tokens,language:Language,farm:string|undefined,signal?:AbortSignal){
      return dairySummarySchema.parse((await http.get('livestock/cattle/dairy-reproduction/summary/',{...options(language,tokens.access),params:{production:'dairy',...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);
    },
    async dairyPhaseKpis(tokens:Tokens,language:Language,phase:DairyPhase,farm:string|undefined,signal?:AbortSignal){
      return dairyKpisSchema.parse((await http.get('livestock/cattle/dairy-reproduction/animals/',{...options(language,tokens.access),params:{production:'dairy',phase,page_size:1,...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);
    },
    async dairyRecord(tokens:Tokens,language:Language,id:string,signal?:AbortSignal){
      return ensureDairyRecord(dairyRecordSchema.parse((await http.get(`livestock/cattle/dairy-reproduction/record/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:{production:'dairy'},signal})).data),id);
    },
    async dairyCommand(tokens:Tokens,language:Language,id:string,farm:string,command:'record-heat'|'cancel-heat'|'breeding-exam'|'dairy-protocol-stage',body:Record<string,string>){
      const response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/${command}/`,body,{...options(language,tokens.access),params:{production:'dairy',farm:z.uuid().parse(farm)}});
      return z.object({detail:z.string()}).passthrough().parse(response.data);
    },
    async dairyVaccines(tokens:Tokens,language:Language,id:string,farm:string,page:number,search:string,signal?:AbortSignal){
      const response=await http.get(`livestock/cattle/animals/${z.uuid().parse(id)}/dairy-vaccinations/`,{
        ...options(language,tokens.access),params:{farm:z.uuid().parse(farm),production:'dairy',page,search:z.string().trim().max(100).parse(search)},signal,
      });
      return vaccinePage.parse(response.data);
    },
    async dairyVaccinate(tokens:Tokens,language:Language,id:string,farm:string,input:DairyVaccinationInput){
      const body=dairyVaccinationInputSchema.parse(input);
      const response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/dairy-vaccinations/`,body,
        {...options(language,tokens.access),params:{farm:z.uuid().parse(farm),production:'dairy'}});
      return z.object({ids:z.array(z.uuid()).length(body.doses.length)}).parse(response.data);
    },
    async dairyDryOff(tokens:Tokens,language:Language,id:string,farm:string,input:DryOffInput){
      const response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/dairy-dry-off/`,dryOffInputSchema.parse(input),{...options(language,tokens.access),params:{production:'dairy',farm:z.uuid().parse(farm)}});
      return z.object({detail:z.string(),management:z.uuid().nullable()}).parse(response.data);
    },
    async dairyGoals(tokens:Tokens,language:Language,signal?:AbortSignal){
      return z.array(dairyGoalSchema).parse((await http.get('livestock/cattle/dairy-reproduction/goals/',{...options(language,tokens.access),params:{production:'dairy'},signal})).data);
    },
    async saveDairyGoals(tokens:Tokens,language:Language,values:Record<string,string>){
      return z.array(dairyGoalSchema).parse((await http.put('livestock/cattle/dairy-reproduction/goals/',values,{...options(language,tokens.access),params:{production:'dairy'}})).data);
    },
    async dairyExit(tokens:Tokens,language:Language,id:string,farm:string,input:{kind:'sale';values:SaleInput}|{kind:'cull';values:CullInput}|{kind:'move';values:{destination:string;reason:string}}){
      const path=input.kind==='sale'?'sell-animal':input.kind==='cull'?'cull':'move-batch';
      const body=input.kind==='sale'?saleInputSchema.parse(input.values):input.kind==='cull'?cullInputSchema.parse(input.values):z.object({destination:z.uuid(),reason:z.string().trim().min(1).max(300)}).parse(input.values);
      const response=await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/${path}/`,body,{...options(language,tokens.access),params:{production:'dairy',farm:z.uuid().parse(farm)}});
      return z.object({}).passthrough().parse(response.data);
    },
    async dairyBatches(tokens:Tokens,language:Language,farm:string,signal?:AbortSignal){
      return z.object({results:z.array(dairyBatchSchema)}).parse((await http.get('livestock/cattle/batches/',{...options(language,tokens.access),params:{farm:z.uuid().parse(farm),status:'active',production:'dairy',page_size:100},signal})).data).results;
    },
    async dairyMedicationLots(tokens:Tokens,language:Language,signal?:AbortSignal){
      return z.object({results:z.array(medicationLotSchema)}).parse((await http.get('livestock/cattle/operations/stock-lots/',{...options(language,tokens.access),params:{page_size:100},signal})).data).results;
    },
    async recordDairyDryOff(tokens:Tokens,language:Language,id:string,farm:string,date:string,notes:string) {
      const response = await http.post(`livestock/cattle/animals/${z.uuid().parse(id)}/record-event/`,
        {kind:'dry_off',date:z.iso.date().parse(date),notes},
        {...options(language,tokens.access),params:{production:'dairy',farm:z.uuid().parse(farm)}});
      return z.object({detail:z.string()}).parse(response.data);
    },
    async dairyGroupDiagnosis(tokens:Tokens,language:Language,input: {farm:string; animals:string[]; diagnosis_date:string; result:string} |
      {farm:string; animals:string[]; operation:string; date:string; sire_info:string; notes:string;
        semen_lot?:string;semen_quantity?:string;
        calvings?:{animal:string;outcome:string;calf_identifier:string;calf_gender:string|null}[]} | {preview_token:string}, events=false) {
      const endpoint=events?'dairy-group-events':'dairy-group-diagnosis';
      const response = await http.post(`livestock/cattle/animals/${endpoint}/`, input, options(language,tokens.access));
      return z.union([
        z.object({count:z.number().int().min(2).max(20)}),
        z.object({preview_token:z.string().min(1), animals:z.array(z.object({id:z.uuid(),identifier:z.string()})).min(2).max(20)}),
      ]).parse(response.data);
    },
    async reproductionPage(tokens:Tokens,language:Language,query:ReproductionQuery,signal?:AbortSignal){const q=reproductionQuerySchema.parse(query);const data=reproductionPageSchema.parse((await http.get('livestock/cattle/animals/mobile-reproduction/',{...options(language,tokens.access),params:{...q,page_size:20},signal})).data);data.results.forEach(row=>ensureReproductionScope(row,q));return data;},
    async reproductionAnimal(tokens:Tokens,language:Language,id:string,query:ReproductionQuery,signal?:AbortSignal){const q=reproductionQuerySchema.parse(query);z.uuid().parse(id);const data=reproductionDetailSchema.parse((await http.get(`livestock/cattle/animals/${id}/mobile-reproduction/`,{...options(language,tokens.access),params:{production:q.production,farm:q.farm},signal})).data);if(data.id!==id)throw Error('reproduction identity');return ensureReproductionScope(data,q);},
    async cattleOverview(tokens:Tokens,language:Language,production:Production,farm?:string,signal?:AbortSignal){return cattleOverviewSchema.parse((await http.get('livestock/cattle/overview/',{...options(language,tokens.access),params:{production:productionSchema.parse(production),...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);},
    async swinePhasePage(tokens:Tokens,language:Language,query:SwinePhaseQuery,signal?:AbortSignal){
      const value=swinePhaseQuerySchema.parse(query);
      const endpoints={marras:'livestock/marras/',matrizes:'livestock/matrizes/',gestacao:'livestock/gestacoes/',maternidade:'livestock/maternidades/',creche:'livestock/creches/',crescimento:'livestock/crescimentos/',engorda:'livestock/engordas/'};
      const data=(await http.get(endpoints[value.phase],{...options(language,tokens.access),params:{species:'suinos',page:value.page,page_size:value.page_size,view:'mobile'},signal})).data;
      const result=parseSwinePhasePage(value.phase,data);
      if(result.page!==value.page||result.page_size!==value.page_size||result.next!==(result.page*result.page_size<result.count)||result.previous!==(result.page>1))throw new Error('invalid swine pagination');
      return result;
    },
    async semenSales(tokens: Tokens, language: Language, signal?: AbortSignal) {
      return semenSaleBook.parse((await http.get('livestock/semen-sales/', {
        ...options(language, tokens.access), signal,
      })).data);
    },
    async sellSemenDoses(tokens: Tokens, language: Language, input: SemenSaleCommand) {
      const command = semenSaleCommand.parse(input);
      const receipt = semenSaleReceipt.parse((await http.post('livestock/semen-sales/', command, options(language, tokens.access))).data);
      if (receipt.reference !== `SALE-SEMEN-${command.request_key}` || receipt.collection !== command.collection ||
          receipt.quantity !== command.quantity || receipt.amount !== semenSaleAmount(command.quantity, command.price)) {
        throw new Error('semen sale receipt');
      }
      return receipt;
    },
    async swineLaborHistory(tokens: Tokens, language: Language, query: LaborQuery, signal?: AbortSignal) {
      const q = laborQuerySchema.parse(query);
      return laborPageSchema.parse((await http.get('finance/transactions/swine-labor/', {
        ...options(language, tokens.access), params: { start: q.start, end: q.end, page: q.page, page_size: 20 }, signal,
      })).data);
    },
    async saveSwineLabor(tokens: Tokens, language: Language, input: LaborCommand, replaces?: string) {
      const command = laborCommandSchema.parse(input);
      const path = replaces ? `finance/transactions/${z.uuid().parse(replaces)}/swine-labor-edit/` : 'finance/transactions/swine-labor/';
      let response;
      try {
        response = await http.post(path, command, options(language, tokens.access));
      } catch (error) {
        if (isAxiosError(error) && (!error.response || error.response.status === 408 || error.response.status >= 500)) {
          throw new SwineLaborUnconfirmed();
        }
        throw error;
      }
      const row = laborRowSchema.safeParse(response.data);
      if (!row.success || row.data.reference !== `LABOR-SWINE-${command.request_key}` || row.data.due_date !== command.date ||
          row.data.amount !== laborTotal(command.type, command.people, command.quantity, command.rate)) {
        throw new SwineLaborUnconfirmed();
      }
      return row.data;
    },
    async cancelSwineLabor(tokens: Tokens, language: Language, id: string) {
      try {
        await http.post(`finance/transactions/${z.uuid().parse(id)}/swine-labor-cancel/`, {}, options(language, tokens.access));
      } catch (error) {
        if (isAxiosError(error) && (!error.response || error.response.status === 408 || error.response.status >= 500)) {
          throw new SwineLaborUnconfirmed();
        }
        throw error;
      }
    },
    async swineSales(tokens: Tokens, language: Language, signal?: AbortSignal) {
      return swineSales.parse((await http.get('livestock/batches/sales/', {
        ...options(language, tokens.access), params: { species: 'suinos' }, signal,
      })).data);
    },
    async swineRecordDetail(tokens:Tokens,language:Language,phase:SwinePhase,id:string,signal?:AbortSignal):Promise<SwineRecordDetail>{
      const key=z.string().trim().min(1).max(100).parse(id);
      const config={...options(language,tokens.access),params:{species:'suinos'},signal};
      const animalData=async(animalId:string)=>(
        await http.get(`livestock/animals/${encodeURIComponent(z.string().trim().min(1).max(100).parse(animalId))}/`,config)
      ).data;
      let data:unknown;
      let relatedAnimal:unknown;
      if(phase==='marras'||phase==='matrizes'){
        data=(await http.get(`livestock/animals/${encodeURIComponent(key)}/`,config)).data;
      }else if(phase==='gestacao'&&key.startsWith('cob_')){
        data=await animalData(key.slice(4));
      }else if(phase==='gestacao'){
        data=(await http.get(`livestock/pregnancies/${encodeURIComponent(key)}/`,{...options(language,tokens.access),params:{species:'suinos'},signal})).data;
        const pregnancy=swinePregnancyDetailSchema.parse(data);
        relatedAnimal=await animalData(String(pregnancy.female));
      }else if(phase==='maternidade'){
        data=(await http.get(`livestock/births/${encodeURIComponent(key)}/`,{...options(language,tokens.access),params:{species:'suinos'},signal})).data;
        const birth=swineBirthDetailSchema.parse(data);
        relatedAnimal=await animalData(String(birth.female));
      }else{
        data=(await http.get(`livestock/batches/${encodeURIComponent(key)}/`,{...config,params:{...config.params,view:'mobile'}})).data;
      }
      return parseSwineRecordDetail(phase,key,data,relatedAnimal);
    },
    async swineBatchHistory(tokens:Tokens,language:Language,id:string,page:number,pageSize:number,signal?:AbortSignal):Promise<SwineBatchHistoryPage>{
      const key=z.string().trim().min(1).max(100).parse(id);
      const currentPage=z.number().int().min(1).max(100000).parse(page);
      const size=z.number().int().min(1).max(100).parse(pageSize);
      const data=(await http.get(`livestock/batches/${encodeURIComponent(key)}/history/`,{
        ...options(language,tokens.access),
        params:{species:'suinos',view:'mobile',page:currentPage,page_size:size},
        signal,
      })).data;
      return parseSwineBatchHistoryPage(data,currentPage,size);
    },
    async registerSwineBatchWeight(tokens:Tokens,language:Language,id:string,input:SwineBatchWeightCommand):Promise<SwineBatchWeightReceipt>{
      const batchId=z.uuid().parse(id);
      const command=swineBatchWeightCommandSchema.parse(input);
      let response;
      try{
        response=await http.post(`livestock/batches/${batchId}/register-weight/`,command,{
          ...options(language,tokens.access),
          params:{species:'suinos',view:'mobile'},
        });
      }catch(error){
        if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SwineBatchWeightUnconfirmed();
        throw error;
      }
      const result=swineBatchWeightReceiptSchema.safeParse(response.data);
      if(!result.success||result.data.batch_id!==batchId||result.data.phase!==command.phase||result.data.request_key!==command.request_key||result.data.weight_kg!==command.weight_kg||result.data.weighing_date!==command.weighing_date)throw new SwineBatchWeightUnconfirmed();
      return result.data;
    },
    async registerSwineMating(tokens:Tokens,language:Language,id:string,input:SwineMatingCommand):Promise<SwineMatingReceipt>{
      const femaleId=z.uuid().parse(id);
      const command=swineMatingCommandSchema.parse(input);
      let response;
      try{
        response=await http.post(`livestock/animals/${femaleId}/register-mating/`,command,{
          ...options(language,tokens.access),
          params:{species:'suinos',view:'mobile'},
        });
      }catch(error){
        if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SwineMatingUnconfirmed();
        throw error;
      }
      const result=swineMatingReceiptSchema.safeParse(response.data);
      if(!result.success||result.data.female_id!==femaleId||result.data.request_key!==command.request_key||result.data.mating_date!==command.mating_date||result.data.mating_type!==command.mating_type||result.data.sire_info!==command.sire_info)throw new SwineMatingUnconfirmed();
      return result.data;
    },
    async swineDiagnosisOptions(tokens:Tokens,language:Language,id:string,signal?:AbortSignal):Promise<SwineDiagnosisOptions>{
      const animalId=z.uuid().parse(id);
      const data=swineDiagnosisOptionsSchema.parse((await http.get(`livestock/animals/${animalId}/mobile-diagnosis/`,{
        ...options(language,tokens.access),
        params:{species:'suinos'},
        signal,
      })).data);
      if(data.animal.id!==animalId)throw new Error('swine diagnosis identity');
      return data;
    },
    async saveSwineDiagnosis(tokens:Tokens,language:Language,id:string,input:SwineDiagnosisInput):Promise<SwineDiagnosisReceipt>{
      const animalId=z.uuid().parse(id);
      const command=swineDiagnosisInputSchema.parse(input);
      let response;
      try{
        response=await http.post(`livestock/animals/${animalId}/diagnose-pregnancy/`,command,{
          ...options(language,tokens.access),
          params:{species:'suinos',view:'mobile'},
        });
      }catch(error){
        if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SwineDiagnosisUnconfirmed();
        if(isAxiosError(error)&&error.response?.status===409)throw new SwineDiagnosisContextChanged();
        throw error;
      }
      const result=swineDiagnosisReceiptSchema.safeParse(response.data);
      if(!result.success||result.data.animal!==animalId||result.data.mating!==command.expected_mating||result.data.result!==command.result||command.result==='positive'&&result.data.status!=='gestante'||command.result==='negative'&&result.data.status==='gestante')throw new SwineDiagnosisUnconfirmed();
      return result.data;
    },
    async swineTransitionOptions(tokens: Tokens, language: Language, kind: SwineTransitionKind, id: string, signal?: AbortSignal) {
      const path = swineTransitions[kind];
      const target = z.uuid().parse(id);
      const response = await http.get(`livestock/${path.resource}/${target}/${path.options}/`, {
        ...options(language, tokens.access), params: { species: 'suinos' }, signal,
      });
      const data = swineTransitionOptions.parse(response.data);
      if (data.id !== target || data.kind !== kind) throw new Error('swine transition identity');
      return data;
    },
    async recordSwineTransition(tokens: Tokens, language: Language, id: string, input: SwineTransitionInput) {
      const command = swineTransitionInput.parse(input);
      const { kind, ...body } = command;
      const target = z.uuid().parse(id);
      const path = swineTransitions[kind];
      let response;
      try {
        response = await http.post(`livestock/${path.resource}/${target}/${path.action}/`, body, {
          ...options(language, tokens.access), params: { species: 'suinos', view: 'mobile' },
        });
      } catch (error) {
        if (isAxiosError(error) && (!error.response || error.response.status === 408 || error.response.status >= 500)) {
          throw new SwineTransitionUnconfirmed();
        }
        throw error;
      }
      const result = swineTransitionReceipt.safeParse(response.data);
      if (!result.success || result.data.id !== target || result.data.kind !== kind ||
          result.data.request_key !== body.request_key || result.data.date !== body.date ||
          (command.kind === 'loss' && result.data.reason !== command.reason) ||
          (command.kind === 'discard' && (result.data.batch !== null || !result.data.status)) ||
          (command.kind !== 'loss' && command.kind !== 'discard' && (!result.data.batch || result.data.quantity !== command.quantity)) ||
          (command.kind === 'transfer' && (result.data.batch !== target || result.data.destination !== command.destination)) ||
          (command.kind === 'close' && (result.data.batch !== target || result.data.remaining !== 0 || !result.data.status)) ||
          (command.kind === 'mortality' && (result.data.batch !== target || result.data.remaining === undefined)) ||
          (command.kind === 'sale' && (result.data.batch !== target || result.data.remaining === undefined ||
            !result.data.reference || result.data.due_date !== command.due_date ||
            result.data.amount !== swineSaleAmount(command.weight_kg, command.price_per_kg)))) {
        throw new SwineTransitionUnconfirmed();
      }
      return result.data;
    },
    async swineBirthOptions(tokens:Tokens,language:Language,id:string,signal?:AbortSignal):Promise<SwineBirthOptions>{
      const pregnancyId=z.uuid().parse(id);
      const data=swineBirthOptionsSchema.parse((await http.get(`livestock/pregnancies/${pregnancyId}/mobile-birth/`,{
        ...options(language,tokens.access),
        params:{species:'suinos'},
        signal,
      })).data);
      if(data.pregnancy.id!==pregnancyId)throw new Error('swine birth identity');
      return data;
    },
    async recordSwineBirth(tokens:Tokens,language:Language,id:string,input:SwineBirthInput):Promise<SwineBirthReceipt>{
      const pregnancyId=z.uuid().parse(id);
      const command=swineBirthInputSchema.parse(input);
      let response;
      try{
        response=await http.post(`livestock/pregnancies/${pregnancyId}/record-birth/`,command,{
          ...options(language,tokens.access),
          params:{species:'suinos',view:'mobile'},
        });
      }catch(error){
        if(isAxiosError(error)&&(!error.response||error.response.status===408||error.response.status>=500))throw new SwineBirthUnconfirmed();
        if(isAxiosError(error)&&error.response?.status===409)throw new SwineBirthContextChanged();
        throw error;
      }
      const result=swineBirthReceiptSchema.safeParse(response.data);
      if(!result.success||result.data.pregnancy!==pregnancyId||result.data.request_key!==command.request_key||result.data.birth_date!==command.birth_date||result.data.live_born!==command.live_born||result.data.stillborn!==command.stillborn||result.data.mummified!==command.mummified)throw new SwineBirthUnconfirmed();
      return result.data;
    },
    async saveCattleBatch(tokens:Tokens,language:Language,values:BatchInput,production:Production,farm:string,id?:string){
      const config={...options(language,tokens.access),params:{production:productionSchema.parse(production),...(id?{farm:z.uuid().parse(farm)}:{})}};
      const response=id?await http.patch(`livestock/cattle/batches/${z.uuid().parse(id)}/`,batchPayload(values),config):await http.post('livestock/cattle/batches/',batchPayload(values,{farm,production}),config);
      return ensureCattleScope(batchSchema.parse(response.data),production,farm);
    },
    async cattleTransfer(tokens:Tokens,language:Language,input:TransferInput,preview?:TransferPreview){
      const data=transferInput.parse(input);const response=await http.post('livestock/cattle/operations/transfers/',{...data,preview:!preview,...(preview?{expected_source:preview.source_before,expected_destination:preview.destination_before}:{})},options(language,tokens.access));
      return preview?z.object({id:z.uuid()}).parse(response.data):transferPreviewSchema.parse(response.data);
    },
    async dairyOverview(tokens:Tokens,language:Language,date:string,signal?:AbortSignal){
      const day=z.iso.date().parse(date);
      const result=dairyOverviewSchema.parse((await http.get('livestock/cattle/dairy-overview/',{...options(language,tokens.access),params:{date:day},signal})).data);
      if(result.date!==day)throw new Error('invalid dairy reference date');
      return result;
    },
    async milkSummary(tokens:Tokens,language:Language,date:string,farm?:string,signal?:AbortSignal){return milkSummarySchema.parse((await http.get('livestock/cattle/milk/day-summary/',{...options(language,tokens.access),params:{date:z.iso.date().parse(date),...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);},
    async milkPage(tokens:Tokens,language:Language,query:MilkQuery,signal?:AbortSignal){
      const {kind,...params}=milkQuerySchema.parse(query);const path={cows:'milk/cows/',records:'milk/',totals:'milk-totals/'}[kind];
      const {date,...scope}=params;
      const data=(await http.get(`livestock/cattle/${path}`,{...options(language,tokens.access),params:kind==='totals'?{...scope,covering_date:date,page_size:20}:{...params,page_size:20},signal})).data;
      if(kind==='cows'){
        const page=milkCowPageSchema.parse(data);
        if(page.results.some(row=>(params.farm&&row.farm!==params.farm)||(params.entry_status&&row.entry_status!==params.entry_status)))throw new Error('invalid milk scope');
        return page;
      }
      if(kind==='records')return milkRecordPageSchema.parse(data);
      const result=milkTotalPageSchema.parse(data);
      if(result.results.some(row=>(params.farm&&row.farm!==params.farm)||(row.period_start??row.date)>date||row.date<date))throw new Error('invalid milk scope');
      return result;
    },
    async milkDetail(tokens:Tokens,language:Language,mode:MilkCommand['mode'],id:string,signal?:AbortSignal){const path=z.enum(['individual','total']).parse(mode)==='individual'?'milk':'milk-totals';const data=(await http.get(`livestock/cattle/${path}/${z.uuid().parse(id)}/`,{...options(language,tokens.access),signal})).data;const record=mode==='individual'?milkRecordSchema.parse(data):milkTotalSchema.parse(data);if(record.id!==id)throw new Error('invalid milk identity');return record;},
    async dairyFeedingHistory(tokens:Tokens,language:Language,farm:string,page:number,signal?:AbortSignal,filters?:DairyFeedHistoryFilters){
      const query=dairyFeedingHistoryQuerySchema.parse({farm,page,filters});
      const data=(await http.get('livestock/cattle/dairy-feeding/',{...options(language,tokens.access),params:{farm:query.farm,resource:'history',page:query.page,page_size:20,...(query.filters?{details:1,...query.filters}:{})},signal})).data;
      return dairyFeedingHistoryPage(data,query.farm);
    },
    async dairyFeedingCatalog(tokens:Tokens,language:Language,query:DairyFeedingCatalogQuery,signal?:AbortSignal){
      const value=dairyFeedingCatalogQuerySchema.parse(query);
      const data=(await http.get('livestock/cattle/dairy-feeding/',{...options(language,tokens.access),params:{farm:value.farm,page:value.page,page_size:20,search:value.search,
        ...(value.categories?.length?{categories:value.categories.join(',')}:{}),...(value.situation?{situation:value.situation}:{}),
        ...(value.start?{start:value.start}:{}),...(value.end?{end:value.end}:{}),...(value.details?{details:1}:{}),...(value.select_all?{select_all:1}:{})},signal})).data;
      return dairyFeedingCatalog(data);
    },
    async saveDairyFeeding(tokens:Tokens,language:Language,input:DairyFeedingWrite){
      const write:DairyFeedingWrite=input.kind==='supply'
        ?{kind:'supply',command:dairyFeedingCommandSchema.parse(input.command)}
        :{kind:'cancel',command:dairyFeedingCancellationSchema.parse(input.command)};
      const path=write.kind==='supply'?'livestock/cattle/dairy-feeding/':'livestock/cattle/dairy-feeding/cancel/';
      try{
        const response=await http.post(path,write.command,options(language,tokens.access));
        return validateDairyFeedingWriteReceipt(write,response.data);
      }catch(error){
        if(isAxiosError(error)&&error.response&&[400,401,403,404,409,422].includes(error.response.status))throw error;
        throw new DairyFeedingSaveUnconfirmed();
      }
    },
    async reconcileDairyFeeding(tokens:Tokens,language:Language,input:DairyFeedingWrite,signal?:AbortSignal){
      const write:DairyFeedingWrite=input.kind==='supply'
        ?{kind:'supply',command:dairyFeedingCommandSchema.parse(input.command)}
        :{kind:'cancel',command:dairyFeedingCancellationSchema.parse(input.command)};
      const {farm,request_key}=write.command;
      const receipt=(await http.get(`livestock/cattle/dairy-worksheet/${farm}/${request_key}/`,{...options(language,tokens.access),signal})).data;
      return validateDairyFeedingWriteReceipt(write,receipt);
    },
    async dairyWorksheet(tokens:Tokens,language:Language,route:WorksheetRoute,signal?:AbortSignal){
      const input=worksheetRoute.parse(route);
      const {data}=await http.get('livestock/cattle/dairy-worksheet/',{...options(language,tokens.access),params:{...input,page_size:1},signal});
      const sheet=worksheetSchema.parse(data);
      if(sheet.farm!==input.farm||sheet.date!==input.date||sheet.results.some(row=>row.id!==input.animal||row.farm!==input.farm))throw Error('worksheet scope');
      return sheet;
    },
    async saveDairyWorksheet(tokens:Tokens,language:Language,command:WorksheetCommand){
      const input=worksheetCommandSchema.parse(command);
      const {data}=await http.post('livestock/cattle/dairy-worksheet/',input,options(language,tokens.access));
      return worksheetReceipt(data,input);
    },
    async reconcileDairyWorksheet(tokens:Tokens,language:Language,command:WorksheetCommand){
      const input=worksheetCommandSchema.parse(command);
      const {data}=await http.get(`livestock/cattle/dairy-worksheet/${input.farm}/${input.request_key}/`,options(language,tokens.access));
      return worksheetReceipt(data,input);
    },
    async saveMilk(tokens:Tokens,language:Language,command:MilkCommand,values:MilkValues){
      const value=milkCommandSchema.parse(command),path=value.mode==='individual'?'milk':'milk-totals';
      const body=milkPayload(values),config={...options(language,tokens.access),...(value.mode==='total'?{params:{view:'mobile'}}:{})};const response=value.id?await http.patch(`livestock/cattle/${path}/${value.id}/`,body,config):await http.post(`livestock/cattle/${path}/`,{...body,date:value.date,...(value.mode==='individual'?{animal:value.animal,session:value.session}:{farm:value.farm})},config);
      const record=value.mode==='individual'?milkRecordSchema.parse(response.data):milkTotalSchema.parse(response.data);
      if(('farm' in record&&isPeriodMilkTotal(record))||record.date!==value.date||('animal' in record?(value.mode!=='individual'||record.animal!==value.animal||record.session!==value.session):(record.farm!==value.farm)))throw new Error('invalid milk confirmation');
      return record;
    },
    async saveCattleAnimal(tokens:Tokens,language:Language,values:AnimalInput,production:Production,farm?:string,id?:string,requestKey?:string){
      const params={production:productionSchema.parse(production),...(id&&farm?{farm:z.uuid().parse(farm)}:{})};
      const config=options(language,tokens.access);
      const key=!id&&requestKey?z.uuid().parse(requestKey):undefined;
      if(key){
        const {data}=await http.get('livestock/animals/registration-sync/',config);
        if(data?.version!==1)throw new Error('registration sync unavailable');
      }
      const response=id?await http.patch(`livestock/cattle/animals/${z.uuid().parse(id)}/`,animalPayload(values),{...options(language,tokens.access),params})
        :await http.post('livestock/cattle/animals/',animalPayload(values,{farm:z.uuid().parse(farm),production}),{...config,params,...(key?{headers:{...config.headers,'Idempotency-Key':key}}:{})});
      if(key&&response.headers['idempotency-key']!==key)throw new Error('unconfirmed animal registration');
      return ensureCattleScope(animalSchema.parse(response.data),production,farm);
    },
    async recordCattleWeight(tokens:Tokens,language:Language,kind:CattleKind,id:string,production:Production,farm:string,values:WeightInput,requestKey?:string){
      return z.object({id:z.uuid()}).parse((await http.post(`livestock/cattle/${z.enum(['animals','batches']).parse(kind)}/${z.uuid().parse(id)}/register-weight/`,{weight_kg:values.weight_kg.replace(',','.'),weighing_date:values.weighing_date,notes:values.notes,...(requestKey?{request_key:z.uuid().parse(requestKey)}:{})},{...options(language,tokens.access),params:{production:productionSchema.parse(production),farm:z.uuid().parse(farm)}})).data);
    },
    async cattleList(tokens:Tokens,language:Language,query:CattleQuery,signal?:AbortSignal){
      const value=cattleQuerySchema.parse(query);const {kind,status,...params}=value;
      const data=(await http.get(`livestock/cattle/${kind}/`,{...options(language,tokens.access),params:{...params,...(status==='all'?{}:{status}),view:'operational',page_size:20},signal})).data;
      const page=kind==='animals'?animalPageSchema.parse(data):batchPageSchema.parse(data);
      page.results.forEach(record=>{
        ensureCattleScope(record,value.production,value.farm);
        if(value.withdrawal&&(!('milk_withdrawal_until' in record)||!record.milk_withdrawal_until))throw Error('milk withdrawal scope');
      });return page;
    },
    async cattleDetail(tokens:Tokens,language:Language,kind:CattleKind,id:string,production:Production,farm?:string,signal?:AbortSignal){
      const resource=z.enum(['animals','batches']).parse(kind);
      const data=(await http.get(`livestock/cattle/${resource}/${z.uuid().parse(id)}/`,{...options(language,tokens.access),params:{production:productionSchema.parse(production),...(farm?{farm:z.uuid().parse(farm)}:{}),view:'operational'},signal})).data;
      return ensureCattleScope(kind==='animals'?animalSchema.parse(data):batchSchema.parse(data),production,farm);
    },
    async cattleHistory(tokens:Tokens,language:Language,id:string,production:Production,page:number,farm?:string,signal?:AbortSignal){
      return historyPageSchema.parse((await http.get(`livestock/cattle/animals/${z.uuid().parse(id)}/full-history/`,{...options(language,tokens.access),params:{production:productionSchema.parse(production),page:z.number().int().min(1).parse(page),page_size:20,view:'operational',...(farm?{farm:z.uuid().parse(farm)}:{})},signal})).data);
    },
    /** CPF/CNPJ of the person (billing document when the organization has none); digits only. */
    async saveProfileDocument(tokens: Tokens, language: Language, document: string) {
      const digits = z.string().regex(/^(?:\d{11}|\d{14})?$/).parse(document.replace(/\D/g, ''));
      return profileSchema.parse((await http.patch('auth/me/', {document: digits}, options(language, tokens.access))).data);
    },
    async saveProfileContacts(tokens: Tokens, language: Language, contacts: UserContact[]) {
      return profileSchema.parse((await http.patch('auth/me/', {contacts: userContactsSchema.parse(contacts)}, options(language, tokens.access))).data);
    },
    async organizationContacts(tokens: Tokens, language: Language, signal?: AbortSignal) {
      const response = await http.get('organizations/me/', {...options(language, tokens.access), signal});
      return organizationContactSchema.array().parse(response.data.contacts ?? []);
    },
    async saveOrganizationContact(tokens: Tokens, language: Language, draft: OrganizationContactDraft, id?: string) {
      const config = options(language, tokens.access);
      const response = id ? await http.patch(`organizations/contacts/${encodeURIComponent(id)}/`, draft, config)
        : await http.post('organizations/contacts/', draft, config);
      return organizationContactSchema.parse(response.data);
    },
    async removeOrganizationContact(tokens: Tokens, language: Language, id: string) {
      await http.delete(`organizations/contacts/${encodeURIComponent(id)}/`, options(language, tokens.access));
    },
    async profile(tokens:Tokens,language:Language,signal?:AbortSignal){return profileSchema.parse((await http.get('auth/me/',{...options(language,tokens.access),signal})).data);},
    /** The organization's own farm: dairy has no subdivisions and always records on it. */
    async organizationFarm(tokens:Tokens,language:Language,signal?:AbortSignal){return farmSchema.parse((await http.get('farms/organization/',{...options(language,tokens.access),signal})).data);},
    async farms(tokens:Tokens,language:Language,page:number,signal?:AbortSignal){return farmsSchema.parse((await http.get('farms/',{...options(language,tokens.access),params:{page:z.number().int().min(1).parse(page),page_size:25},signal})).data);},
    async searchEntities(tokens:Tokens,language:Language,query:SearchQuery,signal?:AbortSignal){
      const parsed=searchQuerySchema.parse(query);
      const paths={animal:'livestock/animals/',batch:'livestock/batches/',crop:'crops/plantations/',inventory:'inventory/items/',structure:'farms/structures/'};
      return parseSearch(parsed.kind,(await http.get(paths[parsed.kind],{...options(language,tokens.access),params:{search:parsed.search,page:parsed.page,page_size:20,...(parsed.kind==='inventory'?{view:'operational'}:{})},signal})).data);
    },
    async agenda(tokens: Tokens, language: Language, query: AgendaQuery, signal?: AbortSignal) {
      return agendaPageSchema.parse((await http.get('tasks/agenda/', { ...options(language,tokens.access), params:{...agendaQuerySchema.parse(query),page_size:25}, signal })).data);
    },
    async agendaOptions(tokens: Tokens, language: Language, signal?: AbortSignal) {
      return taskOptionsSchema.parse((await http.get('tasks/agenda-options/',{...options(language,tokens.access),signal})).data);
    },
    async saveAgendaTask(tokens: Tokens, language: Language, payload: TaskInput | {status:string}, id?:string, assignedTo?:string, key?:string) {
      const full='title' in payload?taskInputSchema.parse(payload):null;
      const body=full??z.object({status:z.enum(['open','in_progress','done','cancelled'])}).parse(payload);
      const response=id ? await http.patch(`tasks/${z.uuid().parse(id)}/`,body,options(language,tokens.access))
        : await http.post('tasks/',{...body,assigned_to:z.uuid().parse(assignedTo)},key?{...options(language,tokens.access),headers:{...options(language,tokens.access).headers,'Idempotency-Key':z.uuid().parse(key)}}:options(language,tokens.access));
      const receipt=taskSchema.parse(response.data);
      if((id&&receipt.id!==id)||receipt.status!==body.status||(full&&(receipt.title!==full.title||receipt.due_date!==full.due_date))||(!id&&(receipt.assigned_to!==assignedTo||receipt.farm!==(full?.farm??null))))throw new Error('invalid task confirmation');
      return receipt;
    },
    async agendaTask(tokens: Tokens, language: Language, id: string, signal?: AbortSignal) {
      const record=taskSchema.parse((await http.get(`tasks/${z.uuid().parse(id)}/`, { ...options(language,tokens.access), signal })).data);
      if(record.id!==id)throw new Error('invalid task identity');
      return record;
    },
    async google(credential: string, language: Language) {
      if (!credential.trim()) throw new AuthFailure('googleFailed');
      return loginTokens((await http.post('auth/google/', { credential }, options(language))).data);
    },
    async dashboard(tokens: Tokens, language: Language, period: string, signal?: AbortSignal) {
      return dashboardSchema.parse((await http.get('reports/dashboard/', { ...options(language, tokens.access), params: { period: 'month', period_value: period }, signal })).data);
    },
    async register(values: Registration, language: Language) {
      // Match web: account creation returns to login, without persisting the returned tokens.
      // Parsing strips arbitrary role/tenant fields. The server owns organization creation.
      await http.post('auth/register/', registrationSchema.parse(values), options(language));
    },
    async login(credentials: Credentials, language: Language) {
      return loginTokens((await http.post('auth/login/', credentials, options(language))).data);
    },
    async verifyLogin(challenge: string, code: string, language: Language) {
      return tokensSchema.parse((await http.post('auth/login/verify/', {challenge,code}, options(language))).data);
    },
    async accountSecurity(tokens: Tokens, language: Language, signal?: AbortSignal) {
      return accountSecuritySchema.parse((await http.get('auth/security/', {...options(language,tokens.access),signal})).data);
    },
    async revokeOtherSessions(tokens: Tokens, language: Language) {
      await http.post('auth/security/sessions/revoke-others/',{},options(language,tokens.access));
    },
    async startAuthenticator(tokens: Tokens, language: Language, password: string) {
      return z.object({secret:z.string()}).parse((await http.post('auth/security/authenticator/start/',{password},options(language,tokens.access))).data);
    },
    async enableAuthenticator(tokens: Tokens, language: Language, code: string) {
      return z.object({recovery_codes:z.array(z.string())}).parse((await http.post('auth/security/authenticator/enable/',{code},options(language,tokens.access))).data);
    },
    async disableAuthenticator(tokens: Tokens, language: Language, password: string, code: string) {
      await http.post('auth/security/authenticator/disable/',{password,code},options(language,tokens.access));
    },
    async changeCurrentPassword(tokens: Tokens, language: Language, old: string, password: string, confirmation: string) {
      await http.post('auth/change-password/',{old_password:old,new_password:password,new_password_confirm:confirmation},options(language,tokens.access));
    },
    async user(tokens: Tokens, language: Language) {
      return userSchema.parse((await http.get('auth/me/', options(language, tokens.access))).data);
    },
    async organization(tokens: Tokens, language: Language) {
      // Schema strips subscription and other unrelated fields before storage/state.
      return organizationSchema.parse((await http.get('organizations/me/', options(language, tokens.access))).data);
    },
    async logout(tokens: Tokens, language: Language) {
      await http.post('auth/logout/', { refresh: tokens.refresh }, options(language));
    },
    async recover(email: string, language: Language) {
      await http.post('auth/password-recovery/', { email }, options(language));
    },
    async changePassword(tokens: Tokens, password: string, confirmation: string, language: Language) {
      await http.post('auth/force-change-password/', { new_password: password, new_password_confirm: confirmation }, options(language, tokens.access));
    },
  };
}
export type AuthApi = ReturnType<typeof createAuthApi>;
/** The vet procedure may have been saved (timeout, 5xx or unreadable answer): check before repeating. */
export class VetSaveUnconfirmed extends Error {}
/** The server refused the procedure (validation); ``message`` is the server text when available. */
export class VetSaveRejected extends Error {}
/** First readable text of an error body: project envelope {error:{detail,message}} or DRF {detail}/{field:[msg]}. */
export function firstApiMessage(value:unknown,depth=0):string|undefined{
  if(typeof value==='string')return value.trim().slice(0,400)||undefined;
  if(depth>4||!value||typeof value!=='object')return undefined;
  const record=value as Record<string,unknown>;
  const ordered=record.error&&typeof record.error==='object'?[(record.error as Record<string,unknown>).detail,(record.error as Record<string,unknown>).message]:Object.values(record);
  for(const item of Array.isArray(value)?value:ordered){const found=firstApiMessage(item,depth+1);if(found)return found;}
  return undefined;
}

export class FeedingSaveUnconfirmed extends Error {}

export class NotificationSaveUnconfirmed extends Error {}


export class VaccinationSaveUnconfirmed extends Error {}

export class HealthSaveUnconfirmed extends Error {}

export class MedicationSaveUnconfirmed extends Error {}

export class DiagnosisSaveUnconfirmed extends Error {}
export class DiagnosisContextChanged extends Error {}

export class MatingSaveUnconfirmed extends Error {}
export class MatingContextChanged extends Error {}

export class BirthSaveUnconfirmed extends Error {}
export class BirthContextChanged extends Error {}
