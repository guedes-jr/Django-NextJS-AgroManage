"use client";

import { useEffect, useState } from "react";
import { platformApi } from "@/services/platformApi";

type Row = { id: string; name: string; onboarding_completed_at: string; first_operation_at: string | null; hours_to_first_operation: number | null; checklist_completed_at: string | null; returned_next_week: boolean | null };
type Report = { period_days: number; cohort: number; activated: number; activation_rate: number | null; median_hours_to_first_operation: number | null; checklist_completed: number; checklist_rate: number | null;
  next_week_eligible: number; returned_next_week: number; next_week_return_rate: number | null; organizations: Row[]; definitions: Record<string, string> };
const tabular = { fontVariantNumeric: "tabular-nums" as const };
const pct = (value: number | null) => value == null ? "—" : `${value.toLocaleString("pt-BR")}%`;
const day = (value: string | null) => value ? new Date(value).toLocaleDateString("pt-BR") : "—";

/** Activation of the first useful operation (backend apps/platform_admin/activation.py). */
export default function ActivationPage() {
  const [days, setDays] = useState(90);
  const [data, setData] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    platformApi.get<Report>("platform/activation/", { params: { days } }).then(({ data }) => { if (active) { setData(data); setFailed(false); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [days]);
  return <>
    <div className="d-flex flex-wrap justify-content-between gap-3 mb-4">
      <div><div className="platform-label mb-2">Clientes</div><h1 className="h2 fw-bold mb-1">Ativação</h1><p className="text-muted mb-0">Tempo até o primeiro lançamento útil e retorno na semana seguinte, por organização que concluiu o primeiro acesso.</p></div>
      <label className="small align-self-start">Período<select className="form-select form-select-sm mt-1" value={days} onChange={event => setDays(Number(event.target.value))}>{[30, 90, 180, 365].map(value => <option key={value} value={value}>Últimos {value} dias</option>)}</select></label>
    </div>
    {failed && <div className="alert alert-danger" role="alert">Não foi possível carregar o relatório.</div>}
    {!data && !failed && <div className="spinner-border text-success" role="status"><span className="visually-hidden">Carregando…</span></div>}
    {data && <>
      <div className="row g-3 mb-3" style={tabular}>
        {[["Organizações no período", String(data.cohort), "concluíram o primeiro acesso"], ["Ativadas", pct(data.activation_rate), `${data.activated} com a primeira produção`],
          ["Tempo mediano", data.median_hours_to_first_operation == null ? "—" : `${data.median_hours_to_first_operation.toLocaleString("pt-BR")} h`, "até o primeiro lançamento"],
          ["Primeiros passos", pct(data.checklist_rate), `${data.checklist_completed} concluíram`], ["Retorno na semana seguinte", pct(data.next_week_return_rate), `${data.returned_next_week} de ${data.next_week_eligible} com a janela completa`]]
          .map(([label, value, note]) => <div key={label} className="col-sm-6 col-xl"><article className="platform-card p-3 h-100"><div className="small text-muted">{label}</div><div className="h4 fw-bold mb-0">{value}</div><div className="small text-muted">{note}</div></article></div>)}
      </div>
      <section className="platform-card p-3"><div className="table-responsive"><table className="table table-sm align-middle mb-0" style={tabular}>
        <thead><tr><th>Organização</th><th>Primeiro acesso</th><th>Primeira produção</th><th className="text-end">Horas</th><th>Primeiros passos</th><th>Voltou na semana seguinte</th></tr></thead>
        <tbody>{data.organizations.map(row => <tr key={row.id}><td>{row.name}</td><td>{day(row.onboarding_completed_at)}</td><td>{day(row.first_operation_at)}</td><td className="text-end">{row.hours_to_first_operation?.toLocaleString("pt-BR") ?? "—"}</td>
          <td>{row.checklist_completed_at ? "Concluídos" : "Pendentes"}</td><td>{row.returned_next_week == null ? "Aguardando janela" : row.returned_next_week ? "Sim" : "Não"}</td></tr>)}</tbody>
      </table>{!data.organizations.length && <p className="small text-muted mb-0 mt-2">Nenhuma organização concluiu o primeiro acesso no período.</p>}</div>
      <ul className="small text-muted mt-3 mb-0">{Object.values(data.definitions).map(text => <li key={text}>{text}</li>)}</ul></section>
    </>}
  </>;
}
