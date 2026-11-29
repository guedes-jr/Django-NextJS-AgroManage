"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/services/api";

export type WikiEngagement = {
  signed_in: boolean; user: { name: string } | null;
  rating: { average: number | null; count: number; mine: number | null };
  reactions: { code: string; emoji: string; count: number }[]; my_reactions: string[];
  favorite: boolean;
  comments: { id: string; author: string; body: string; created_at: string; mine: boolean }[]; comments_count: number;
};
export type WikiFavorite = { slug: string; title: string; summary: string; book_name: string; saved_at: string };
export type ImprovementRequest = {
  id: string; protocol: string; title: string; description: string; links: string[]; page: string;
  status: "analysis" | "development" | "done" | "declined"; status_display: string; status_note: string; created_at: string; status_changed_at: string | null;
  history: { status: string; at: string; note: string }[]; attachments: { id: string; content_type: string }[];
  author?: string; organization?: string | null;
};

/** Signed-in session of the system as seen from the public documentation (same browser storage). */
export function useWikiSession() {
  const [session, setSession] = useState<{ name: string } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem("access_token")) {
          const user = JSON.parse(window.localStorage.getItem("user") || "{}") as { full_name?: string; email?: string };
          setSession({ name: user.full_name || user.email || "Minha conta" });
        }
      } catch { setSession(null); }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return { session, ready };
}

const signedIn = () => { try { return !!window.localStorage.getItem("access_token"); } catch { return false; } };

export const wikiEngagementApi = {
  async load(slug: string, signal?: AbortSignal) {
    if (signedIn()) return (await apiClient.get<WikiEngagement>(`/wiki/articles/${slug}/engagement/`, { signal })).data;
    const response = await fetch(`/api/v1/wiki/articles/${encodeURIComponent(slug)}/engagement/`, { credentials: "omit", signal });
    if (!response.ok) throw new Error("engagement");
    return response.json() as Promise<WikiEngagement>;
  },
  rate: async (slug: string, score: number) => (await apiClient.post<WikiEngagement>(`/wiki/articles/${slug}/rating/`, { score })).data,
  react: async (slug: string, emoji: string) => (await apiClient.post<WikiEngagement>(`/wiki/articles/${slug}/reactions/`, { emoji })).data,
  favorite: async (slug: string, on: boolean) => (on ? await apiClient.post<WikiEngagement>(`/wiki/articles/${slug}/favorite/`) : await apiClient.delete<WikiEngagement>(`/wiki/articles/${slug}/favorite/`)).data,
  comment: async (slug: string, body: string) => (await apiClient.post<WikiEngagement>(`/wiki/articles/${slug}/comments/`, { body })).data,
  removeComment: async (id: string) => (await apiClient.delete<WikiEngagement>(`/wiki/comments/${id}/`)).data,
  favorites: async () => (await apiClient.get<WikiFavorite[]>("/wiki/favorites/")).data,
  improvements: async () => (await apiClient.get<ImprovementRequest[]>("/wiki/improvements/")).data,
  createImprovement: async (form: FormData) => (await apiClient.post<ImprovementRequest>("/wiki/improvements/", form)).data,
  attachment: async (id: string) => (await apiClient.get<Blob>(`/wiki/improvements/attachments/${id}/`, { responseType: "blob" })).data,
};

export const IMPROVEMENT_TONE: Record<ImprovementRequest["status"], string> = { analysis: "warning", development: "info", done: "success", declined: "secondary" };
