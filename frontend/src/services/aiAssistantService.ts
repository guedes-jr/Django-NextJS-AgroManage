import { translateMessage, type AppLanguage } from "@/lib/localeMessages";
import { AxiosError, AxiosHeaders, isAxiosError } from "axios";
import apiClient from "./api";

export type Subject = "general" | "crops" | "livestock" | "feeding" | "management";
export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: "pending" | "completed" | "blocked" | "failed";
  latency_ms: number | null;
  created_at: string;
}
export interface Conversation {
  id: string;
  title: string;
  subject: Subject;
  is_active: boolean;
  updated_at: string;
  messages?: Message[];
}
export interface Quota {
  enabled: boolean;
  used: number;
  limit: number | null;
  remaining: number | null;
  renews_at: string;
}

export function aiAssistantError(error: unknown, language: AppLanguage = "pt-BR"): string {
  if (isAxiosError(error)) {
    if (typeof error.response?.data?.detail === "string") return error.response.data.detail;
    if (Array.isArray(error.response?.data?.question)) return error.response.data.question.join(" ");
    if (error.code === "ECONNABORTED") return translateMessage(language, "workspace.theResponseTookLongerThanExpectedCheckHistoryBeforeTrying");
  }
  return translateMessage(language, "workspace.couldNotCompleteTheRequestTryAgain");
}

export const aiAssistantService = {
  conversations: async () => {
    const { data } = await apiClient.get<{ results: Conversation[] }>("/ai/conversations/");
    return data.results.filter(item => item.is_active);
  },
  quota: async () => (await apiClient.get<Quota>("/ai/usage/")).data,
  conversation: async (id: string) => (await apiClient.get<Conversation>(`/ai/conversations/${id}/`)).data,
  create: async (subject: Subject) => (await apiClient.post<Conversation>("/ai/conversations/", { subject })).data,
  /** Queued generation (backend "ai" queue): the question returns at once and the answer is polled every 2 s
   * for up to 90 s. A server without the queue answers synchronously with 201 and the same shape. */
  ask: async (id: string, question: string) => {
    const response = await apiClient.post<{ message: Message; quota?: Quota; pending?: boolean }>(`/ai/conversations/${id}/ask/`, { question, async: true }, { timeout: 120000 });
    if (response.status !== 202) return response.data as { message: Message; quota: Quota };
    const started = Date.now();
    while (Date.now() - started < 90000) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const { data } = await apiClient.get<{ status: string; error_code: string; detail: string; blocked: boolean; message: Message | null; quota: Quota }>(`/ai/conversations/${id}/messages/${response.data.message.id}/`);
      if (data.status === "pending") continue;
      if (data.message) return { message: data.message, quota: data.quota };
      throw new AxiosError(data.detail || "failed", data.blocked ? "422" : "503", undefined, undefined,
        { status: data.blocked ? 422 : 503, statusText: "", headers: {}, config: { headers: new AxiosHeaders() }, data: { detail: data.detail, blocked: data.blocked } });
    }
    throw new AxiosError("timeout", "ECONNABORTED");
  },
  rename: async (id: string, title: string) => (await apiClient.patch<Conversation>(`/ai/conversations/${id}/`, { title })).data,
  remove: async (id: string) => { await apiClient.delete(`/ai/conversations/${id}/`); },
};
