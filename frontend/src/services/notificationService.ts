import apiClient from "./api";

export interface Notification {
  id: string;
  type: string;
  category: string;
  category_display: string;
  priority: string;
  title: string;
  message: string;
  group_items?: {message: string; at: string}[];
  promotion?: {body: string; images: {id: string; image: string}[]; link_url: string; link_label: string} | null;
  link: string | null;
  is_read: boolean;
  read_at: string | null;
  occurrence_count: number;
  last_occurred_at: string | null;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
}

type NotificationPage = { count: number; next: string | null; previous: string | null; results: Notification[] };

export interface NotificationPreference {
  id: string;
  marketing_alerts: boolean;
  stock_alerts: boolean;
  animal_alerts: boolean;
  financial_alerts: boolean;
  report_alerts: boolean;
  email_notifications: boolean;
  push_notifications: boolean;
  whatsapp_reproductive_alerts: boolean;
  telegram_reproductive_alerts?: boolean;
  frequency: string;
  external_channels?: ExternalChannels;
  updated_at: string;
}

/** Shared with Mobile: external channels (e-mail, push, WhatsApp, Telegram) depend on the role. */
export type ExternalChannels = { allowed: boolean; reason: "" | "role_not_allowed"; roles: string[] };

export type TelegramConnectionStatus = "unavailable" | "disconnected" | "awaiting_telegram" | "awaiting_phone" | "ready_to_confirm" | "connected" | "role_not_allowed";
export type TelegramConnection = { status: TelegramConnectionStatus; link?: string; requires_phone_verification?: boolean };
const telegramConnectionPath = "/notifications/telegram/connection/";
export type PushDevices = {
  devices: { id: string; platform: "android" | "ios"; app_version: string; last_seen_at: string; last_push_at: string | null }[];
  browsers: { id: string; user_agent: string; last_seen_at: string }[];
};

export const notificationService = {
  pushDevices: async (signal?: AbortSignal) =>
    (await apiClient.get<PushDevices>("/notifications/push-devices/", { signal })).data,
  removePushDevice: async (id: string) => { await apiClient.delete(`/notifications/push-devices/${id}/`); },
  getTelegramConnection: async (signal?: AbortSignal) =>
    (await apiClient.get<TelegramConnection>(telegramConnectionPath, { signal })).data,
  startTelegramConnection: async () =>
    (await apiClient.post<TelegramConnection>(telegramConnectionPath)).data,
  confirmTelegramConnection: async () =>
    (await apiClient.post<TelegramConnection>(telegramConnectionPath + "confirm/")).data,
  removeTelegramConnection: async () =>
    (await apiClient.delete<TelegramConnection>(telegramConnectionPath)).data,

  getAll: async (params?: Record<string, string | number | boolean>): Promise<Notification[]> => {
    const response = await apiClient.get<NotificationPage | Notification[]>("/notifications/", { params });
    if (Array.isArray(response.data)) return response.data;
    return Array.isArray(response.data?.results) ? response.data.results : [];
  },

  getUnreadCount: async (): Promise<{ unread_count: number }> => {
    const response = await apiClient.get<{ unread_count: number }>("/notifications/unread-count/");
    return response.data;
  },

  markAsRead: async (id: string): Promise<void> => {
    await apiClient.patch(`/notifications/${id}/`, { is_read: true });
  },

  markAllAsRead: async (): Promise<void> => {
    await apiClient.post("/notifications/mark-all-read/");
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/notifications/${id}/`);
  },

  archive: async (id: string): Promise<Notification> => {
    const response = await apiClient.post<Notification>(`/notifications/${id}/archive/`);
    return response.data;
  },

  unarchive: async (id: string): Promise<Notification> => {
    const response = await apiClient.post<Notification>(`/notifications/${id}/unarchive/`);
    return response.data;
  },

  archiveRead: async (): Promise<void> => { await apiClient.post("/notifications/archive-read/"); },

  getPushConfig: async (): Promise<{ public_key: string }> => (await apiClient.get("/notifications/web-push-config/")).data,
  savePushSubscription: async (data: { endpoint: string; p256dh: string; auth: string }): Promise<void> => { await apiClient.post("/notifications/push-subscriptions/", data); },

  getPreferences: async (): Promise<NotificationPreference> => {
    const response = await apiClient.get<NotificationPreference>("/notifications/preferences/");
    return response.data;
  },

  updatePreferences: async (data: Partial<NotificationPreference>): Promise<NotificationPreference> => {
    const response = await apiClient.patch<NotificationPreference>("/notifications/preferences/", data);
    return response.data;
  },
};

export default notificationService;
