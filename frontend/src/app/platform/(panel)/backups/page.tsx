"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PLATFORM_STAFF, platformApi } from "@/services/platformApi";
import type { PlatformStaff } from "@/types/platform";

type Row = { organization: { id: string; name: string }; frequency: "daily" | "weekly"; hour: number; retention: number; last_verified_at: string | null; last_size: number | null;
  last_failure: { stage: string; code: string; at: string } | null; alerts: { code: string; severity: string }[] };
const ALERTS: Record<string, string> = { late: "Atrasado", consecutive_failures: "3 falhas seguidas", quota_exceeded: "Cota insuficiente" };
const tabular = { fontVariantNumeric: "tabular-nums" as const };

/** External backups (apps/backups): organizations with backup on, last verified copy, failures and retention. */
export default function BackupsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retention, setRetention] = useState<Record<string, string>>({});
  const [staff] = useState<PlatformStaff | null>(() => { if (typeof window === "undefined") return null; try { const raw = localStorage.getItem(PLATFORM_STAFF); return raw ? JSON.parse(raw) : null; } catch { return null; } });
  const canEdit = ["platform_owner", "platform_admin"].includes(staff?.role ?? "");
  const load = useCallback(() => platformApi.get<{ results: Row[] }>("platform/backups/").then(({ data }) => { setRows(data.results); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const save = async (id: string) => { try { await platformApi.patch(`platform/backups/${id}/`, { retention: Number(retention[id]) }); await load(); } catch { setFailed(true); } };
  return <>
    <div className="mb-4"><div className="platform-label mb-2">Gestão da plataforma</div><h1 className="h2 fw-bold mb-1">Backups</h1>
      <p className="text-muted mb-0">Cópias criptografadas por organização. O destino e as credenciais ficam em <Link href="/platform/integrations">Integrações → Armazenamento e backup</Link>; ativação, frequência e horário ficam com o administrador de cada organização.</p></div>
    {failed && <div className="alert alert-danger" role="alert">Não foi possível carregar os backups. <button className="btn btn-link btn-sm p-0" onClick={() => void load()}>Tentar novamente</button></div>}
    {!rows && !failed && <div className="spinner-border text-success" role="status"><span className="visually-hidden">Carregando…</span></div>}
    {rows && <section className="platform-card p-3"><div className="table-responsive"><table className="table table-sm align-middle mb-0" style={tabular}>
      <thead><tr><th>Organização</th><th>Agenda</th><th>Última cópia verificada</th><th>Última falha</th><th>Alertas</th><th>Retenção</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.organization.id}><td>{row.organization.name}</td><td>{row.frequency === "weekly" ? "Semanal" : "Diária"} · {String(row.hour).padStart(2, "0")}:00</td>
        <td>{row.last_verified_at ? new Date(row.last_verified_at).toLocaleString("pt-BR") : "—"}{row.last_size != null && <div className="small text-muted">{(row.last_size / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB</div>}</td>
        <td className="small">{row.last_failure ? `${row.last_failure.stage}: ${row.last_failure.code} · ${new Date(row.last_failure.at).toLocaleString("pt-BR")}` : "—"}</td>
        <td>{row.alerts.length ? row.alerts.map(alert => <span key={alert.code} className={`badge me-1 text-bg-${alert.severity === "critical" ? "danger" : "warning"}`}>{ALERTS[alert.code] ?? alert.code}</span>) : <span className="text-success small">Em dia</span>}</td>
        <td>{canEdit ? <form className="d-flex gap-2" onSubmit={event => { event.preventDefault(); void save(row.organization.id); }}><input type="number" min={1} max={365} className="form-control form-control-sm" style={{ width: 80 }} aria-label={`Retenção de ${row.organization.name}`} value={retention[row.organization.id] ?? String(row.retention)} onChange={event => setRetention(current => ({ ...current, [row.organization.id]: event.target.value }))}/><button className="btn btn-sm btn-outline-secondary">Salvar</button></form> : `${row.retention} cópias`}</td>
      </tr>)}</tbody>
    </table>{!rows.length && <p className="small text-muted mb-0 mt-2">Nenhuma organização com backup ativado.</p>}</div></section>}
  </>;
}
