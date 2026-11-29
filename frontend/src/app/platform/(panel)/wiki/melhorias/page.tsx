"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { platformApi, PLATFORM_STAFF } from "@/services/platformApi";
import type { PlatformStaff } from "@/types/platform";
import type { ImprovementRequest } from "@/components/wiki/wikiEngagement";

const LABEL: Record<ImprovementRequest["status"], string> = { analysis: "Em análise", development: "Em desenvolvimento", done: "Feito", declined: "Não aprovado" };
const TONE: Record<ImprovementRequest["status"], string> = { analysis: "warning", development: "info", done: "success", declined: "secondary" };
const NEXT: Record<ImprovementRequest["status"], { status: ImprovementRequest["status"]; label: string }[]> = {
  analysis: [{ status: "development", label: "Aprovar (em desenvolvimento)" }, { status: "declined", label: "Não aprovar" }],
  development: [{ status: "done", label: "Concluir (feito)" }, { status: "analysis", label: "Voltar para análise" }],
  done: [{ status: "development", label: "Reabrir" }], declined: [{ status: "analysis", label: "Reavaliar" }],
};

function Attachment({ id }: { id: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let objectUrl = "";
    platformApi.get<Blob>(`platform/wiki/improvements/attachments/${id}/`, { responseType: "blob" }).then(({ data }) => { objectUrl = URL.createObjectURL(data); setUrl(objectUrl); }).catch(() => undefined);
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element -- private image loaded as a local blob
  return url ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt="Anexo da sugestão" style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }}/></a> : <span className="small text-muted">…</span>;
}

/** /platform → Wiki → improvement protocols: review, approve (development), finish (done) or decline. */
export default function ImprovementAdmin() {
  const [status, setStatus] = useState<"" | ImprovementRequest["status"]>("analysis");
  const [data, setData] = useState<{ counts: Record<string, number>; results: ImprovementRequest[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [staff] = useState<PlatformStaff | null>(() => { if (typeof window === "undefined") return null; try { const raw = localStorage.getItem(PLATFORM_STAFF); return raw ? JSON.parse(raw) : null; } catch { return null; } });
  const canEdit = ["platform_owner", "platform_admin"].includes(staff?.role ?? "");
  const load = useCallback(() => platformApi.get("platform/wiki/improvements/", { params: status ? { status } : {} }).then(({ data }) => { setData(data); setFailed(false); }).catch(() => setFailed(true)), [status]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const change = async (row: ImprovementRequest, target: ImprovementRequest["status"]) => {
    try { await platformApi.patch(`platform/wiki/improvements/${row.id}/`, { status: target, note: notes[row.id] ?? "" }); setNotes(current => ({ ...current, [row.id]: "" })); await load(); }
    catch { setFailed(true); }
  };
  return <div className="platform-management">
    <header className="platform-page-header"><div><div className="platform-label">Conhecimento</div><h1>Sugestões de melhoria</h1><p>Protocolos abertos pelos usuários na documentação. A observação de cada mudança aparece para o autor no perfil.</p></div>
      <div className="platform-actions"><Link href="/platform/wiki" className="btn btn-outline-secondary">Artigos</Link><Link href="/platform/wiki/interacoes" className="btn btn-outline-secondary">Interações</Link></div></header>
    <div className="d-flex flex-wrap gap-2 mb-3">{(["analysis", "development", "done", "declined", ""] as const).map(value => <button key={value || "all"} className={`btn btn-sm ${status === value ? "btn-success" : "btn-outline-secondary"}`} onClick={() => setStatus(value)}>
      {value ? LABEL[value] : "Todas"}{value && data ? ` · ${data.counts[value] ?? 0}` : ""}</button>)}</div>
    {failed && <div className="alert alert-danger py-2" role="alert">Não foi possível carregar ou salvar. <button className="btn btn-link btn-sm p-0" onClick={() => void load()}>Tentar novamente</button></div>}
    {!data ? <p role="status" className="small">Carregando…</p> : !data.results.length ? <p className="text-muted">Nenhum protocolo nesta situação.</p> :
      <div className="d-flex flex-column gap-3">{data.results.map(row => <article key={row.id} className="platform-card p-3">
        <div className="d-flex flex-wrap justify-content-between gap-2"><div><span className="small text-muted" style={{ fontVariantNumeric: "tabular-nums" }}>{row.protocol} · {new Date(row.created_at).toLocaleString("pt-BR")} · {row.author}{row.organization ? ` (${row.organization})` : ""}</span><h2 className="h6 fw-bold mb-1">{row.title}</h2></div>
          <span className={`badge text-bg-${TONE[row.status]} align-self-start`}>{LABEL[row.status]}</span></div>
        <p className="mb-2" style={{ whiteSpace: "pre-wrap" }}>{row.description}</p>
        {row.links.length > 0 && <ul className="small mb-2">{row.links.map(link => <li key={link}><a href={link} target="_blank" rel="noopener noreferrer nofollow">{link} <ExternalLink size={11}/></a></li>)}</ul>}
        {row.attachments.length > 0 && <div className="d-flex flex-wrap gap-2 mb-2">{row.attachments.map(item => <Attachment key={item.id} id={item.id}/>)}</div>}
        {row.page && <div className="small text-muted mb-2">Enviada a partir de {row.page}</div>}
        {row.history.length > 1 && <ol className="small text-muted mb-2">{row.history.map((item, index) => <li key={index}>{LABEL[item.status as ImprovementRequest["status"]] ?? item.status} · {new Date(item.at).toLocaleString("pt-BR")}{item.note ? ` — ${item.note}` : ""}</li>)}</ol>}
        {canEdit && <div className="d-flex flex-wrap gap-2 align-items-center">
          <input className="form-control form-control-sm" style={{ maxWidth: 360 }} placeholder="Observação para o autor (opcional)" value={notes[row.id] ?? ""} onChange={event => setNotes(current => ({ ...current, [row.id]: event.target.value }))} maxLength={500}/>
          {NEXT[row.status].map(item => <button key={item.status} className={`btn btn-sm ${item.status === "declined" || item.status === "analysis" ? "btn-outline-secondary" : "btn-success"}`} onClick={() => void change(row, item.status)}>{item.label}</button>)}
        </div>}
      </article>)}</div>}
  </div>;
}
