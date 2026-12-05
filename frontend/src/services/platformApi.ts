import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import type { PaginatedResponse } from "@/types";

import type {
  PlatformDashboard,
  IntegrationCatalog, IntegrationConfigurationItem, IntegrationOperationRow, IntegrationPayload, OrganizationPaymentGateway, PushCredential, PushDiagnosis, PushOverview,
  OrganizationBatch, OrganizationBatchItem, OrganizationBatchSelection,
  OrganizationAdoption,
  OrganizationOperations,
  PlatformOrganization,
  PlatformOrganizationPage,
  PlatformStaff,
  PlatformUserDetail,
  PlatformUserFormOptions,
  PlatformUserPage,
  PlatformUserPasswordReset,
  PlatformUserUpdate,
  OrganizationSegmentOverview,
  OrganizationDiscountOverview,
  DiscountPayload,
  PlatformCoupon,
  SegmentCatalogEntry,
  PlatformPlan,
  PlatformPlanPage,
  PlatformSubscriptionPage,
  PlatformFinanceDashboard,
  PlatformFinanceReport,
  PlatformInvoiceDetails,
  PlatformInvoicePage,
  PlatformHealth,
  PlatformTaskRunPage,
  PlatformFeatureFlag,
  PlatformAnnouncement,
  PlatformMaintenance,
  SqlHistoryPage,
  SqlQueryResult,
  ApprovedQuery,
  SqlExplainResult,
  SandboxGrant,
  SandboxGrantPage,
  SandboxExecutionResult,
  SandboxStatus,
  SandboxExecutionPage,
  OrganizationFormPayload,
  OrganizationCreatePayload,
  OrganizationResponsiblePage,
  OrganizationRegistration,
  PlatformSubscription,
  PlatformPayment,
  OrganizationQuotaUsage,
  OrganizationQuotaOverrides,
  PlatformTeamMember,
  PlatformTeamMemberPayload,
  PlatformTeamPage,
  PlatformAuditLogPage,
  PlatformDemoRequest,
  PlatformDemoRequestPage,
  PlatformSupportAccess,
  PlatformSupportAccessPage,
  CommercialDashboard,
  PlatformAIDashboard,
  PlatformAIOperations,
  PlatformAITestResult,
  PlatformAIProvider,
  PlatformAIModel,
  PlatformAIModelSyncRun,
  PlatformAffiliate,
  PlatformAffiliateCommissionPage,
  PlatformAffiliateDashboard,
  PlatformAffiliatePage,
  PlatformAffiliateReferralPage,
  PlatformPaymentGateway,
} from "@/types/platform";

const envUrl = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
const baseURL = envUrl.endsWith("/") ? envUrl : `${envUrl}/`;

export const PLATFORM_ACCESS_TOKEN = "platform_access_token";
export const PLATFORM_REFRESH_TOKEN = "platform_refresh_token";
export const PLATFORM_STAFF = "platform_staff";

export const platformApi = axios.create({
  baseURL,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
  timeout: 15000,
});

platformApi.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem(PLATFORM_ACCESS_TOKEN);
    if (token && config.headers) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshing = false;
let waiting: Array<(token: string | null) => void> = [];

platformApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (error.response?.status !== 401 || !request || request._retry) {
      return Promise.reject(error);
    }

    request._retry = true;
    if (refreshing) {
      return new Promise<string | null>((resolve) => waiting.push(resolve)).then((token) => {
        if (!token) return Promise.reject(error);
        request.headers.Authorization = `Bearer ${token}`;
        return platformApi(request);
      });
    }

    const refresh = localStorage.getItem(PLATFORM_REFRESH_TOKEN);
    if (!refresh) {
      clearPlatformSession();
      window.location.href = "/login";
      return Promise.reject(error);
    }

    refreshing = true;
    try {
      const { data } = await axios.post<{ access: string }>(`${baseURL}auth/token/refresh/`, { refresh });
      localStorage.setItem(PLATFORM_ACCESS_TOKEN, data.access);
      waiting.forEach((resolve) => resolve(data.access));
      request.headers.Authorization = `Bearer ${data.access}`;
      return platformApi(request);
    } catch (refreshError) {
      waiting.forEach((resolve) => resolve(null));
      clearPlatformSession();
      window.location.href = "/login";
      return Promise.reject(refreshError);
    } finally {
      waiting = [];
      refreshing = false;
    }
  },
);

export function clearPlatformSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(PLATFORM_ACCESS_TOKEN);
  localStorage.removeItem(PLATFORM_REFRESH_TOKEN);
  localStorage.removeItem(PLATFORM_STAFF);
}

export function setPlatformSession(access: string, refresh: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PLATFORM_ACCESS_TOKEN, access);
  localStorage.setItem(PLATFORM_REFRESH_TOKEN, refresh);
}

export type WhatsAppSession = {
  configured: boolean; status: string; connected: boolean; detail: string; checked_at: string; qrcode?: string | null;
};
export type WhatsAppAccount = { name: string; phone: string };
export type WhatsAppDeliveryStatus = "pending" | "sent" | "failed" | "skipped" | "unknown";
export type WhatsAppAlerts = {
  count: number; next: string | null; previous: string | null;
  overview: { checked_at: string; opted_in_users: number; eligible_users: number; invalid_phone_users: number; alert_types: string[]; counts: Record<WhatsAppDeliveryStatus, number> };
  results: { id: string; title: string; recipient: string; phone: string; organization: string; status: WhatsAppDeliveryStatus; attempts: number; last_error: string; created_at: string; updated_at: string; delivered_at: string | null }[];
};

export type WhatsAppManagedSession = {
  name: string; status: string; state_since: string; observed_at: string;
  elapsed_seconds: number; suspected_stuck: boolean; last_error: string;
  detail: string; configured_session: boolean; can_close: boolean; can_reconnect: boolean;
};
export type WhatsAppQueueMessage = {id:string;title:string;recipient:string;phone:string;organization_name:string;category:string;body:string;status:WhatsAppDeliveryStatus;status_display:string;attempts:number;last_error:string;processing_until:string|null;scheduled_for:string;created_at:string;delivered_at:string|null;updated_at:string;is_edited:boolean;history:{at:string;action:string;status?:string;body?:string;previous_body?:string;actor?:string;error?:string;note?:string}[]};
export type WhatsAppQueuePage = {count:number;next:string|null;previous:string|null;results:WhatsAppQueueMessage[];counts:Partial<Record<WhatsAppDeliveryStatus,number>>;routine:{check_seconds:number;dispatch_seconds:number;last_check?:{status:string;started_at:string|null;finished_at:string|null}|null}};
export type WhatsAppSessionList = {
  results: WhatsAppManagedSession[]; count: number; page: number; has_next: boolean;
  detail: string; checked_at: string; recovery_enabled: boolean;
};

export const platformService = {
  async whatsappWebStatus() { return (await platformApi.get<WhatsAppSession>("platform/whatsapp-web/status/", {timeout: 65000})).data; },
  async startWhatsappWeb() { return (await platformApi.post<{status:string|null;qrcode?:string|null}>("platform/whatsapp-web/start/", {}, {timeout: 65000})).data; },
  async whatsappWebQrCode() { return (await platformApi.get<{qrcode:string|null;status:string|null}>("platform/whatsapp-web/qrcode/")).data; },
  async disconnectWhatsappWeb() { return (await platformApi.post<{status:string}>("platform/whatsapp-web/disconnect/", {})).data; },
  async whatsappAccount() { return (await platformApi.get<{account:WhatsAppAccount|null;detail:string}>("platform/whatsapp-web/account/")).data; },
  async reconnectWhatsappWeb() { return (await platformApi.post<{status:string|null;qrcode?:string|null}>("platform/whatsapp-web/reconnect/", {}, {timeout: 95000})).data; },
  async whatsappSessions(page = 1) { return (await platformApi.get<WhatsAppSessionList>("platform/whatsapp-web/sessions/", {params: {page}, timeout: 65000})).data; },
  async manageWhatsappSession(name: string, operation: "close" | "reconnect") { return (await platformApi.post<{status:string;detail:string}>(`platform/whatsapp-web/sessions/${encodeURIComponent(name)}/action/`, {operation, confirm: operation === "close"}, {timeout: 125000})).data; },
  async restartWhatsappService() { return (await platformApi.post<{detail:string;succeeded:boolean}>("platform/whatsapp-web/restart-service/", {confirm_all_sessions:true}, {timeout: 45000})).data; },
  async whatsappAlerts(page = 1, status: WhatsAppDeliveryStatus | "" = "") { return (await platformApi.get<WhatsAppAlerts>("platform/whatsapp-web/alerts/", {params: {page, status}})).data; },
  async whatsappContacts() { return (await platformApi.get<{id:string;name:string;phone:string;organization:string}[]>("platform/whatsapp-web/messages/")).data; },
  async sendWhatsappMessage(phone:string,message:string) { return (await platformApi.post("platform/whatsapp-web/messages/",{phone,message})).data; },
  async login(email: string, password: string) {
    const { data } = await axios.post<{
      access: string;
      refresh: string;
    }>(`${baseURL}auth/login/`, { email, password });
    setPlatformSession(data.access, data.refresh);
    try {
      const staff = await this.me();
      localStorage.setItem(PLATFORM_STAFF, JSON.stringify(staff));
      return staff;
    } catch (error) {
      clearPlatformSession();
      throw error;
    }
  },
  async me() {
    const { data } = await platformApi.get<PlatformStaff>("platform/me/");
    return data;
  },
  async dashboard() {
    const { data } = await platformApi.get<PlatformDashboard>("platform/dashboard/");
    return data;
  },
  async paymentGateways() {
    const { data } = await platformApi.get<PlatformPaymentGateway[]>("platform/payment-gateways/");
    return data;
  },
  async updatePaymentGateway(id:string,payload:Partial<Pick<PlatformPaymentGateway,"display_name"|"environment"|"is_enabled"|"is_default"|"settings">> & {credentials?:Record<string,string>;clear_credentials?:boolean}) {
    const { data } = await platformApi.patch<PlatformPaymentGateway>(`platform/payment-gateways/${id}/`,payload);
    return data;
  },
  async pushOverview() {
    const { data } = await platformApi.get<PushOverview>("platform/push/overview/");
    return data;
  },
  async pushDiagnosis(q: string) {
    const { data } = await platformApi.get<PushDiagnosis[]>("platform/push/users/", { params: { q } });
    return data;
  },
  async pushTest(deviceId: string) {
    const { data } = await platformApi.post<{ status: string; reason: string; detail: string; ticket: string }>(`platform/push/devices/${deviceId}/test/`);
    return data;
  },
  async pushPause(provider: "expo" | "web_push", paused: boolean) {
    const { data } = await platformApi.post<{ provider: string; paused: boolean }>("platform/push/pause/", { provider, paused });
    return data;
  },
  async pushOrganization(id: string, enabled: boolean, reason = "") {
    const { data } = await platformApi.post<{ organization: string; push_enabled: boolean; result: string }>(`platform/push/organizations/${id}/`, { enabled, reason });
    return data;
  },
  async pushDevicesDeactivate(filters: { app_version?: string; organization?: string; inactive_days?: number; platform?: string }, dryRun: boolean) {
    const { data } = await platformApi.post<{ matching?: number; deactivated?: number }>("platform/push/devices/deactivate/", { ...filters, dry_run: dryRun });
    return data;
  },
  async pushCredentials() {
    const { data } = await platformApi.get<PushCredential[]>("platform/push/credentials/");
    return data;
  },
  async pushReceiptsNow() {
    const { data } = await platformApi.post<{ confirmed: number }>("platform/push/receipts/");
    return data;
  },
  async integrationCatalog() {
    const { data } = await platformApi.get<IntegrationCatalog>("platform/integrations/catalog/");
    return data;
  },
  async integrations() {
    const { data } = await platformApi.get<IntegrationConfigurationItem[]>("platform/integrations/");
    return data;
  },
  async createIntegration(payload: IntegrationPayload) {
    const { data } = await platformApi.post<IntegrationConfigurationItem>("platform/integrations/", payload);
    return data;
  },
  async updateIntegration(id: string, payload: IntegrationPayload) {
    const { data } = await platformApi.patch<IntegrationConfigurationItem>(`platform/integrations/${id}/`, payload);
    return data;
  },
  async testIntegration(id: string) {
    const { data } = await platformApi.post<{ healthy: boolean; message: string; configuration: IntegrationConfigurationItem }>(`platform/integrations/${id}/test/`);
    return data;
  },
  async sendIntegrationTestEmail(id: string, to: string) {
    const { data } = await platformApi.post<{ sent: boolean; message: string; reason: string }>(`platform/integrations/${id}/test-email/`, { to }, { validateStatus: status => status === 200 || status === 502 });
    return data;
  },
  async integrationOperations(params: Record<string, string>) {
    const { data } = await platformApi.get<IntegrationOperationRow[]>("platform/integrations/operations/", { params });
    return data;
  },
  async aiDashboard() {
    const { data } = await platformApi.get<PlatformAIDashboard>("platform/ai/dashboard/");
    return data;
  },
  async aiOperations() {
    const { data } = await platformApi.get<PlatformAIOperations>("platform/ai/operations/");
    return data;
  },
  async aiTestNow() {
    const { data } = await platformApi.post<PlatformAITestResult>("platform/ai/test/");
    return data;
  },
  async updateOrganizationAI(id: string, payload: { enabled?: boolean; limit?: number }) {
    const { data } = await platformApi.patch<{id:string;enabled:boolean;limit:number|null}>(`platform/ai/organizations/${id}/`, payload);
    return data;
  },
  async aiProviders() {
    const { data } = await platformApi.get<PlatformAIProvider[]>("platform/ai/providers/");
    return data;
  },
  async updateAIProvider(id:string,payload:Partial<Pick<PlatformAIProvider,"display_name"|"is_enabled"|"is_default"|"timeout_seconds"|"prefer_free_models"|"allow_paid_models"|"max_model_attempts"|"max_output_tokens">> & {api_key?:string;clear_api_key?:boolean}) {
    const { data } = await platformApi.patch<PlatformAIProvider>(`platform/ai/providers/${id}/`,payload);
    return data;
  },
  async aiModels(params?:Record<string,string|boolean>) {
    const { data } = await platformApi.get<PlatformAIModel[]>("platform/ai/models/",{params});
    return data;
  },
  async updateAIModel(id:string,payload:Partial<Pick<PlatformAIModel,"is_enabled"|"is_primary"|"priority">>) {
    const { data } = await platformApi.patch<PlatformAIModel>(`platform/ai/models/${id}/`,payload);
    return data;
  },
  async aiModelSyncRuns() {
    const { data } = await platformApi.get<PlatformAIModelSyncRun[]>("platform/ai/model-sync-runs/");
    return data;
  },
  async syncAIModels(provider: "opencode_zen" | "openrouter" = "opencode_zen") {
    const { data } = await platformApi.post<{task_id?:string;run_id?:string;status:"queued"|"completed"}>("platform/ai/model-sync/",{provider},{timeout:120000});
    return data;
  },
  async organizationPaymentGateway(id: string) {
    return (await platformApi.get<OrganizationPaymentGateway>(`platform/organizations/${id}/payment-gateway/`)).data;
  },
  async updateOrganizationPaymentGateway(id: string, gateway: string | null) {
    return (await platformApi.patch<OrganizationPaymentGateway>(`platform/organizations/${id}/payment-gateway/`, { payment_gateway: gateway })).data;
  },
  async updateOrganizationInvoiceReminder(id: string, enabled: boolean, days: number) {
    return (await platformApi.patch<OrganizationPaymentGateway>(`platform/organizations/${id}/payment-gateway/`, { payment_reminder_enabled: enabled, payment_reminder_days: days })).data;
  },
  async prepareOrganizationBatch(payload: OrganizationBatchSelection) {
    return (await platformApi.post<OrganizationBatch>("platform/organization-batches/", payload)).data;
  },
  async organizationBatches(page = 1) {
    return (await platformApi.get<PaginatedResponse<OrganizationBatch>>("platform/organization-batches/", { params: { page } })).data;
  },
  async organizationBatch(id: string) {
    return (await platformApi.get<OrganizationBatch>(`platform/organization-batches/${id}/`)).data;
  },
  async organizationBatchItems(id: string, page = 1, status = "") {
    return (await platformApi.get<PaginatedResponse<OrganizationBatchItem>>(`platform/organization-batches/${id}/items/`, { params: { page, ...(status ? { status } : {}) } })).data;
  },
  async confirmOrganizationBatch(id: string, expected_total: number) {
    return (await platformApi.post<OrganizationBatch>(`platform/organization-batches/${id}/confirm/`, { expected_total })).data;
  },
  async retryOrganizationBatch(id: string) {
    return (await platformApi.post<OrganizationBatch>(`platform/organization-batches/${id}/retry/`)).data;
  },
  async downloadOrganizationBatch(id: string) {
    return (await platformApi.get<Blob>(`platform/organization-batches/${id}/download/`, { responseType: "blob" })).data;
  },
  async organizations(params?: Record<string, string | number | boolean>) {
    const { data } = await platformApi.get<PlatformOrganizationPage>("platform/organizations/", { params });
    return data;
  },
  async organization(id: string) {
    const { data } = await platformApi.get<PlatformOrganization>(`platform/organizations/${id}/`);
    return data;
  },
  async createOrganization(payload: OrganizationCreatePayload) {
    const { data } = await platformApi.post<PlatformOrganization>("platform/organizations/", payload);
    return data;
  },
  async updateOrganization(id: string, payload: OrganizationFormPayload) {
    const { data } = await platformApi.patch<PlatformOrganization>(`platform/organizations/${id}/`, payload);
    return data;
  },
  async organizationOperations(id: string) {
    return (await platformApi.get<OrganizationOperations>(`platform/organizations/${id}/operation/`)).data;
  },
  async organizationTickets(id: string, params: Record<string, string | number> = {}) {
    return (await platformApi.get<PaginatedResponse<import("@/services/ticketService").SupportTicket>>(`platform/organizations/${id}/tickets/`, { params })).data;
  },
  async organizationAdoption(id: string) {
    return (await platformApi.get<{ metrics: OrganizationAdoption | null }>(`platform/organizations/${id}/adoption/`)).data;
  },
  async organizationUsage(id: string) {
    return (await platformApi.get<OrganizationQuotaUsage>(`platform/organizations/${id}/usage/`)).data;
  },
  async updateOrganizationLimits(id: string, payload: OrganizationQuotaOverrides) {
    return (await platformApi.patch<OrganizationQuotaUsage>(`platform/organizations/${id}/usage/`, payload)).data;
  },
  async reconcileOrganizationStorage(id: string) {
    return (await platformApi.post<OrganizationQuotaUsage>(`platform/organizations/${id}/reconcile-storage/`)).data;
  },
  async organizationRegistration(id: string) {
    return (await platformApi.get<OrganizationRegistration>(`platform/organizations/${id}/registration/`)).data;
  },
  async organizationUsers(id: string, page: number, search: string) {
    return (await platformApi.get<PlatformUserPage>(`platform/organizations/${id}/users/`, { params: { page, search } })).data;
  },
  async organizationSubscription(id: string) {
    return (await platformApi.get<{ subscription: PlatformSubscription | null }>(`platform/organizations/${id}/subscription/`)).data.subscription;
  },
  async organizationInvoices(id: string, page: number, search: string) {
    return (await platformApi.get<PlatformInvoicePage>(`platform/organizations/${id}/invoices/`, { params: { page, search } })).data;
  },
  async organizationPayments(id: string, page: number, search: string) {
    return (await platformApi.get<PaginatedResponse<PlatformPayment>>(`platform/organizations/${id}/payments/`, { params: { page, search } })).data;
  },
  async organizationHistory(id: string, page: number, search: string) {
    return (await platformApi.get<PlatformAuditLogPage>(`platform/organizations/${id}/history/`, { params: { page, search } })).data;
  },
  async organizationSupportAccesses(id: string, page: number, search: string) {
    return (await platformApi.get<PlatformSupportAccessPage>(`platform/organizations/${id}/support-access/`, { params: { page, search } })).data;
  },
  async responsibleCandidates(id: string, params?: { search?: string; page?: number }) {
    const { data } = await platformApi.get<OrganizationResponsiblePage>(`platform/organizations/${id}/responsible-candidates/`, { params });
    return data;
  },
  async transferResponsible(id: string, userId: string, expectedResponsibleId: string | null) {
    const { data } = await platformApi.post<PlatformOrganization>(`platform/organizations/${id}/transfer-responsible/`, { user_id: userId, expected_responsible_id: expectedResponsibleId });
    return data;
  },
  async resendAdministratorInvitation(id: string) {
    const { data } = await platformApi.post<PlatformOrganization>(`platform/organizations/${id}/resend-administrator-invitation/`);
    return data;
  },
  async archiveOrganization(id: string, reason = "") {
    await platformApi.post(`platform/organizations/${id}/archive/`, { reason });
  },
  async suspendOrganization(id: string, reason = "") {
    await platformApi.post(`platform/organizations/${id}/suspend/`, { reason });
  },
  async activateOrganization(id: string, reason = "") {
    await platformApi.post(`platform/organizations/${id}/activate/`, { reason });
  },
  async users(params?: Record<string, string | number | boolean>) {
    const { data } = await platformApi.get<PlatformUserPage>("platform/users/", { params });
    return data;
  },
  async affiliates(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformAffiliatePage>("platform/affiliates/", { params });
    return data;
  },
  async affiliateDashboard() {
    const { data } = await platformApi.get<PlatformAffiliateDashboard>("platform/affiliates/dashboard/");
    return data;
  },
  async createAffiliate(payload: {user_id?:string;full_name?:string;email?:string;initial_password?:string;portal_access_only?:boolean;commission_type:string;commission_value:string;commission_duration:string;currency:string}) {
    const { data } = await platformApi.post<PlatformAffiliate>("platform/affiliates/", payload);
    return data;
  },
  async updateAffiliate(id:string, payload:{commission_type:string;commission_value:string;commission_duration:string;currency:string;customer_discount_kind?:string;customer_discount_value?:string;customer_discount_months?:number|null}) {
    const { data } = await platformApi.patch<PlatformAffiliate>(`platform/affiliates/${id}/`, payload);
    return data;
  },
  async setAffiliateActive(id:string, active:boolean) {
    const action = active ? "activate" : "deactivate";
    const { data } = await platformApi.post<PlatformAffiliate>(`platform/affiliates/${id}/${action}/`);
    return data;
  },
  async setAffiliatePassword(id:string, payload:{new_password:string;new_password_confirm:string;force_password_change:boolean;revoke_sessions:boolean}) {
    const { data } = await platformApi.post<PlatformAffiliate>(`platform/affiliates/${id}/set-password/`, payload);
    return data;
  },
  async affiliateReferrals(params?:Record<string,string|number>) {
    const { data } = await platformApi.get<PlatformAffiliateReferralPage>("platform/affiliate-referrals/", {params});
    return data;
  },
  async affiliateCommissions(params?:Record<string,string|number>) {
    const { data } = await platformApi.get<PlatformAffiliateCommissionPage>("platform/commissions/", {params});
    return data;
  },
  async transitionAffiliateCommission(id:string, action:"approve"|"mark-paid"|"cancel", reason:string) {
    await platformApi.post(`platform/commissions/${id}/${action}/`, {reason});
  },
  async team(params?: Record<string, string | number | boolean>) {
    const { data } = await platformApi.get<PlatformTeamPage>("platform/team/", { params });
    return data;
  },
  async createTeamMember(payload: PlatformTeamMemberPayload) {
    const { data } = await platformApi.post<PlatformTeamMember>("platform/team/", payload);
    return data;
  },
  async updateTeamMember(id: string, payload: Partial<PlatformTeamMemberPayload>) {
    const { data } = await platformApi.patch<PlatformTeamMember>(`platform/team/${id}/`, payload);
    return data;
  },
  async blockTeamMember(id: string) {
    await platformApi.post(`platform/team/${id}/block/`);
  },
  async activateTeamMember(id: string) {
    await platformApi.post(`platform/team/${id}/activate/`);
  },
  async revokeTeamMemberSessions(id: string) {
    await platformApi.post(`platform/team/${id}/revoke-sessions/`);
  },
  async auditLogs(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformAuditLogPage>("platform/audit-logs/", { params });
    return data;
  },
  async demoRequests(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformDemoRequestPage>("platform/demo-requests/", { params });
    return data;
  },
  async decideDemoRequest(id: string, decision: "approve" | "reject", notes = "") {
    const { data } = await platformApi.post<PlatformDemoRequest>(`platform/demo-requests/${id}/${decision}/`, { notes });
    return data;
  },
  async commercialDashboard() {
    const { data } = await platformApi.get<CommercialDashboard>("platform/commercial/dashboard/");
    return data;
  },
  async updateDemoPipeline(id: string, payload: Record<string, unknown>) {
    const { data } = await platformApi.patch<PlatformDemoRequest>(`platform/demo-requests/${id}/pipeline/`, payload);
    return data;
  },
  async scheduleDemo(id: string, payload: Record<string, unknown>) {
    const { data } = await platformApi.post(`platform/demo-requests/${id}/schedule/`, payload);
    return data;
  },
  async auditOptions() {
    const { data } = await platformApi.get<{ actions: string[] }>("platform/audit-logs/options/");
    return data;
  },
  async exportAuditLogs(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<Blob>("platform/audit-logs/export/", { params, responseType: "blob" });
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `auditoria-plataforma-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
  async user(id: string) {
    const { data } = await platformApi.get<PlatformUserDetail>(`platform/users/${id}/`);
    return data;
  },
  async userFormOptions() {
    return (await platformApi.get<PlatformUserFormOptions>("platform/users/form-options/")).data;
  },
  async updateUser(id: string, payload: PlatformUserUpdate) {
    return (await platformApi.patch<PlatformUserDetail>(`platform/users/${id}/`, payload)).data;
  },
  async setUserPassword(id: string, payload: PlatformUserPasswordReset) {
    return (await platformApi.post<PlatformUserDetail>(`platform/users/${id}/set-password/`, payload)).data;
  },
  async organizationSegments(id: string) {
    return (await platformApi.get<OrganizationSegmentOverview>(`platform/organizations/${id}/segments/`)).data;
  },
  async changeOrganizationSegment(id: string, payload: { segment_code: string; contracted: boolean; active?: boolean | null; tier?: string | null; quantity?: number | null; final_monthly_price?: string | null; reason?: string }) {
    return (await platformApi.post<OrganizationSegmentOverview>(`platform/organizations/${id}/segments/`, payload)).data;
  },
  async blockUser(id: string) {
    await platformApi.post(`platform/users/${id}/block/`);
  },
  async activateUser(id: string) {
    await platformApi.post(`platform/users/${id}/activate/`);
  },
  async revokeUserSessions(id: string) {
    await platformApi.post(`platform/users/${id}/revoke-sessions/`);
  },
  async plans() {
    const { data } = await platformApi.get<PlatformPlanPage>("platform/plans/", { params: { page_size: 100 } });
    return data;
  },
  async createPlan(payload: Partial<PlatformPlan>) {
    const { data } = await platformApi.post<PlatformPlan>("platform/plans/", payload);
    return data;
  },
  async updatePlan(id: string, payload: Partial<PlatformPlan>) {
    const { data } = await platformApi.patch<PlatformPlan>(`platform/plans/${id}/`, payload);
    return data;
  },
  async subscriptions(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformSubscriptionPage>("platform/subscriptions/", { params });
    return data;
  },
  async changeSubscriptionPlan(id: string, planId: string, billingCycle: string) {
    await platformApi.post(`platform/subscriptions/${id}/change-plan/`, {
      plan_id: planId,
      billing_cycle: billingCycle,
    });
  },
  async organizationDeletion(id: string) {
    return (await platformApi.get<{ can_delete: boolean; blockers: string[]; confirmation: string; counts: { users: number; farms: number; invoices: number } }>(`platform/organizations/${id}/deletion/`)).data;
  },
  async deleteOrganization(id: string, payload: { confirmation: string; reason: string }) {
    return (await platformApi.post(`platform/organizations/${id}/deletion/`, payload)).data;
  },
  async organizationDiscounts(id: string) {
    return (await platformApi.get<OrganizationDiscountOverview>(`platform/organizations/${id}/discounts/`)).data;
  },
  async addOrganizationDiscount(id: string, payload: DiscountPayload) {
    return (await platformApi.post<OrganizationDiscountOverview>(`platform/organizations/${id}/discounts/`, payload)).data;
  },
  async revokeOrganizationDiscount(id: string, discountId: string) {
    return (await platformApi.post<OrganizationDiscountOverview>(`platform/organizations/${id}/discounts/${discountId}/revoke/`)).data;
  },
  async coupons(params?: Record<string, string | number>) {
    return (await platformApi.get<PaginatedResponse<PlatformCoupon>>("platform/coupons/", { params })).data;
  },
  async saveCoupon(payload: Partial<PlatformCoupon>, id?: string) {
    return id ? (await platformApi.patch<PlatformCoupon>(`platform/coupons/${id}/`, payload)).data : (await platformApi.post<PlatformCoupon>("platform/coupons/", payload)).data;
  },
  async segmentCatalog() {
    return (await platformApi.get<SegmentCatalogEntry[]>("platform/segment-catalog/")).data;
  },
  async saveSegmentCatalog(id: string, payload: Partial<SegmentCatalogEntry>) {
    return (await platformApi.patch<SegmentCatalogEntry>(`platform/segment-catalog/${id}/`, payload)).data;
  },
  async whatsappQueue(params?:Record<string,string|number>){return (await platformApi.get<WhatsAppQueuePage>("platform/whatsapp-web/queue/",{params})).data;},
  async editWhatsAppQueue(id:string,body:string){return (await platformApi.patch<WhatsAppQueueMessage>(`platform/whatsapp-web/queue/${id}/`,{body})).data;},
  async resendWhatsAppQueue(id:string){return (await platformApi.post<WhatsAppQueueMessage>(`platform/whatsapp-web/queue/${id}/`,{confirm_resend:true})).data;},
  async financeDashboard(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformFinanceDashboard>("platform/finance/dashboard/", { params });
    return data;
  },
  async invoices(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformInvoicePage>("platform/invoices/", { params });
    return data;
  },
  async financeReport(params: Record<string,string|number>) {
    return (await platformApi.get<PlatformFinanceReport>("platform/invoices/report/", {params})).data;
  },
  async invoiceDetails(id:string) {
    return (await platformApi.get<PlatformInvoiceDetails>(`platform/invoices/${id}/details/`)).data;
  },
  async financeOrganizations() {
    const results:PlatformOrganization[]=[];
    let page=1;
    while(true) {
      const response=await this.organizations({page,page_size:100});
      results.push(...response.results);
      if(!response.next) return results;
      page++;
    }
  },
  async createInvoice(payload: {organization_id:string; due_date:string; description:string; amount:string}) {
    await platformApi.post("platform/invoices/", payload);
  },
  async recordInvoicePayment(id:string, amount:string, paymentMethod:string, extra?: {paid_at:string;notes:string}) {
    await platformApi.post(`platform/invoices/${id}/record-payment/`, {amount, payment_method:paymentMethod, ...extra});
  },
  async supportAccesses(params?: Record<string, string | number>) {
    const { data } = await platformApi.get<PlatformSupportAccessPage>("platform/support-access/", { params });
    return data;
  },
  async createSupportAccess(payload: { organization_id: string; ticket_reference?: string; justification?: string; duration_minutes?: number }) {
    const {data}=await platformApi.post<{access:string;grant:PlatformSupportAccess}>("platform/support-access/", payload);
    return data;
  },
  async openSupportAccess(id: string) {
    const { data } = await platformApi.post<{ access: string; grant: PlatformSupportAccess }>(`platform/support-access/${id}/open/`);
    return data;
  },
  async revokeSupportAccess(id: string) {
    await platformApi.post(`platform/support-access/${id}/revoke/`);
  },
  async operationsHealth(){ const {data}=await platformApi.get<PlatformHealth>("platform/operations/health/"); return data; },
  async taskRuns(params?:Record<string,string|number>){const {data}=await platformApi.get<PlatformTaskRunPage>("platform/task-runs/",{params});return data;},
  async retryTask(id:string){await platformApi.post(`platform/task-runs/${id}/retry/`);},
  async featureFlags(){const rows:PlatformFeatureFlag[]=[];let page=1;let next=true;while(next){const {data}=await platformApi.get<PaginatedResponse<PlatformFeatureFlag>>("platform/feature-flags/",{params:{page_size:100,page}});rows.push(...data.results);next=!!data.next;page++;}return rows;},
  async saveFeatureFlag(payload:Partial<PlatformFeatureFlag>){if(payload.id)await platformApi.patch(`platform/feature-flags/${payload.id}/`,payload);else await platformApi.post("platform/feature-flags/",payload);},
  async announcements(){const rows:PlatformAnnouncement[]=[];let page=1;let next=true;while(next){const {data}=await platformApi.get<PaginatedResponse<PlatformAnnouncement>>("platform/announcements/",{params:{page_size:100,page}});rows.push(...data.results);next=!!data.next;page++;}return rows;},
  async createAnnouncement(payload:Partial<PlatformAnnouncement>){await platformApi.post("platform/announcements/",payload);},
  async updateAnnouncement(id:string,payload:Partial<PlatformAnnouncement>){await platformApi.patch(`platform/announcements/${id}/`,payload);},
  async maintenance(){const rows:PlatformMaintenance[]=[];let page=1;let next=true;while(next){const {data}=await platformApi.get<PaginatedResponse<PlatformMaintenance>>("platform/maintenance/",{params:{page_size:100,page}});rows.push(...data.results);next=!!data.next;page++;}return rows;},
  async createMaintenance(payload:Partial<PlatformMaintenance>){await platformApi.post("platform/maintenance/",payload);},
  async updateMaintenance(id:string,payload:Partial<PlatformMaintenance>){await platformApi.patch(`platform/maintenance/${id}/`,payload);},
  async systemUpdateStatus() {
    const { data } = await platformApi.get<{
      status: "idle" | "running" | "success" | "failed";
      progress: number;
      logs: string;
    }>("organizations/update-logs/");
    return data;
  },
  async startSystemUpdate() {
    const { data } = await platformApi.post<{ detail: string }>("organizations/update-project/");
    return data;
  },
  async executeSql(query: string) {
    const { data } = await platformApi.post<SqlQueryResult>("platform/operations/sql/execute/", { query });
    return data;
  },
  async explainSql(query: string) {
    const { data } = await platformApi.post<SqlExplainResult>("platform/operations/sql/explain/", { query });
    return data;
  },
  async sqlHistory() {
    const { data } = await platformApi.get<SqlHistoryPage>("platform/sql-history/", { params: { page_size: 20 } });
    return data;
  },
  async approvedQueries() {
    const { data } = await platformApi.get<{ results: ApprovedQuery[] }>("platform/operations/approved-queries/");
    return data.results;
  },
  async runApprovedQuery(key: string, organizationId?: string) {
    const { data } = await platformApi.post<SqlQueryResult>("platform/operations/approved-queries/", {
      key,
      organization_id: organizationId || undefined,
    });
    return data;
  },
  async sandboxGrants() {
    const { data } = await platformApi.get<SandboxGrantPage>("platform/sandbox-grants/", { params: { page_size: 50 } });
    return data;
  },
  async requestSandboxGrant(justification: string, requestedMinutes: number) {
    const { data } = await platformApi.post<SandboxGrant>("platform/sandbox-grants/", {
      justification,
      requested_minutes: requestedMinutes,
    });
    return data;
  },
  async approveSandboxGrant(id: string) {
    const { data } = await platformApi.post<SandboxGrant>(`platform/sandbox-grants/${id}/approve/`);
    return data;
  },
  async rejectSandboxGrant(id: string, reason: string) {
    const { data } = await platformApi.post<SandboxGrant>(`platform/sandbox-grants/${id}/reject/`, { reason });
    return data;
  },
  async revokeSandboxGrant(id: string) {
    const { data } = await platformApi.post<SandboxGrant>(`platform/sandbox-grants/${id}/revoke/`);
    return data;
  },
  async sandboxStatus() {
    const { data } = await platformApi.get<SandboxStatus>("platform/operations/sandbox/status/");
    return data;
  },
  async executeSandboxCode(grantId: string, code: string) {
    const { data } = await platformApi.post<SandboxExecutionResult>("platform/operations/sandbox/execute/", {
      grant_id: grantId,
      code,
    });
    return data;
  },
  async sandboxExecutions() {
    const { data } = await platformApi.get<SandboxExecutionPage>("platform/sandbox-executions/", {
      params: { page_size: 30 },
    });
    return data;
  },
};
