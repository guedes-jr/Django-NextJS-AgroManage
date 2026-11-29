"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EyeOff, MessageSquare, RotateCcw, Star, Trash2 } from "lucide-react";
import { platformApi, PLATFORM_STAFF } from "@/services/platformApi";
import type { PlatformStaff } from "@/types/platform";

type Stat = { slug: string; title: string; book_name: string; views: number; favorites: number; ratings: number; rating_avg: number | null; reactions: Record<string, number>; comments_visible: number; comments_hidden: number };
type Comment = { id: string; article: { slug: string; title: string }; author: string; organization: string | null; body: string; status: "visible" | "hidden"; created_at: string; moderation_reason: string };
const tabular = { fontVariantNumeric: "tabular-nums" as const };

/** /platform → Wiki → interactions: reads, favorites, ratings, reactions and comment moderation. */
export default function WikiEngagementAdmin() {
  const [stats, setStats] = useState<{ emojis: { code: string; emoji: string }[]; results: Stat[] } | null>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [filter, setFilter] = useState<"" | "visible" | "hidden">("");
  const [failed, setFailed] = useState(false);
  const [staff] = useState<PlatformStaff | null>(() => { if (typeof window === "undefined") return null; try { const raw = localStorage.getItem(PLATFORM_STAFF); return raw ? JSON.parse(raw) : null; } catch { return null; } });
  const canModerate = ["platform_owner", "platform_admin"].includes(staff?.role ?? "");
  const load = useCallback(() => Promise.all([
    platformApi.get("platform/wiki/engagement/").then(({ data }) => setStats(data)),
    platformApi.get<Comment[]>("platform/wiki/comments/", { params: filter ? { status: filter } : {} }).then(({ data }) => setComments(data)),
  ]).then(() => setFailed(false)).catch(() => setFailed(true)), [filter]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const moderate = async (id: string, action: "hide" | "show" | "delete") => {
    const reason = action === "hide" ? window.prompt("Motivo da ocultação (opcional)") ?? "" : "";
    if (action === "delete" && !window.confirm("Excluir o comentário definitivamente?")) return;
    await platformApi.post(`platform/wiki/comments/${id}/moderate/`, { action, reason }).catch(() => setFailed(true));
    void load();
  };
  return <div className="platform-management">
    <header className="platform-page-header"><div><div className="platform-label">Conhecimento</div><h1>Interações da wiki</h1><p>Leituras, favoritos, avaliações, reações e moderação dos comentários.</p></div>
      <div className="platform-actions"><Link href="/platform/wiki" className="btn btn-outline-secondary">Artigos</Link><Link href="/platform/wiki/melhorias" className="btn btn-outline-secondary">Sugestões de melhoria</Link></div></header>
    {failed && <div className="alert alert-danger py-2" role="alert">Não foi possível carregar. <button className="btn btn-link btn-sm p-0" onClick={() => void load()}>Tentar novamente</button></div>}
    <section className="platform-card p-3 mb-3"><h2 className="h6 fw-bold">Por artigo</h2>
      {!stats ? <p role="status" className="small">Carregando…</p> : <div className="table-responsive"><table className="table table-sm align-middle mb-0" style={tabular}>
        <thead><tr><th>Artigo</th><th className="text-end">Leituras</th><th className="text-end">Favoritos</th><th className="text-end"><Star size={13}/> Média</th><th>Reações</th><th className="text-end"><MessageSquare size={13}/> Comentários</th></tr></thead>
        <tbody>{stats.results.map(row => <tr key={row.slug}><td><a href={`/ajuda/artigos/${row.slug}`} target="_blank" rel="noopener noreferrer">{row.title}</a><div className="small text-muted">{row.book_name}</div></td>
          <td className="text-end">{row.views}</td><td className="text-end">{row.favorites}</td><td className="text-end">{row.rating_avg ?? "—"}<span className="small text-muted"> ({row.ratings})</span></td>
          <td>{stats.emojis.map(item => row.reactions[item.code] ? <span key={item.code} className="me-2">{item.emoji} {row.reactions[item.code]}</span> : null)}</td>
          <td className="text-end">{row.comments_visible}{row.comments_hidden ? <span className="small text-muted"> · {row.comments_hidden} ocultos</span> : null}</td></tr>)}</tbody>
      </table>{!stats.results.length && <p className="small text-muted mb-0">Nenhum artigo publicado.</p>}</div>}
    </section>
    <section className="platform-card p-3"><div className="d-flex flex-wrap justify-content-between gap-2 mb-2"><h2 className="h6 fw-bold mb-0">Comentários</h2>
      <div className="btn-group btn-group-sm">{([["", "Todos"], ["visible", "Visíveis"], ["hidden", "Ocultos"]] as const).map(([value, label]) => <button key={value} className={`btn ${filter === value ? "btn-success" : "btn-outline-secondary"}`} onClick={() => setFilter(value)}>{label}</button>)}</div></div>
      {!comments ? <p role="status" className="small">Carregando…</p> : comments.length ? <ul className="list-unstyled mb-0">{comments.map(row => <li key={row.id} className="border-top py-2">
        <div className="d-flex flex-wrap justify-content-between gap-2 small text-muted"><span><strong className="text-body">{row.author}</strong>{row.organization ? ` · ${row.organization}` : ""} · <a href={`/ajuda/artigos/${row.article.slug}`} target="_blank" rel="noopener noreferrer">{row.article.title}</a></span><span style={tabular}>{new Date(row.created_at).toLocaleString("pt-BR")}</span></div>
        <p className={`mb-1 ${row.status === "hidden" ? "text-muted text-decoration-line-through" : ""}`}>{row.body}</p>
        {row.status === "hidden" && row.moderation_reason && <div className="small text-muted">Motivo: {row.moderation_reason}</div>}
        {canModerate && <div className="d-flex gap-2">{row.status === "visible" ? <button className="btn btn-sm btn-outline-secondary" onClick={() => void moderate(row.id, "hide")}><EyeOff size={13}/> Ocultar</button>
          : <button className="btn btn-sm btn-outline-secondary" onClick={() => void moderate(row.id, "show")}><RotateCcw size={13}/> Mostrar</button>}
          <button className="btn btn-sm btn-outline-danger" onClick={() => void moderate(row.id, "delete")}><Trash2 size={13}/> Excluir</button></div>}
      </li>)}</ul> : <p className="small text-muted mb-0">Nenhum comentário.</p>}
    </section>
  </div>;
}
