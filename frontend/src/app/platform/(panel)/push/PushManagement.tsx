"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";

import { useToast } from "@/components/ui/Toast";
import { platformService } from "@/services/platformApi";
import type { PlatformOrganization, PushCredential } from "@/types/platform";

const tabular = { fontVariantNumeric: "tabular-nums" as const };
const daysUntil = (value: string) => Math.ceil((new Date(`${value}T12:00:00`).getTime() - new Date().setHours(12, 0, 0, 0)) / 86400000);

/** Push management without the provider consoles: credentials and expiry, push per organization and bulk token deactivation. */
export function PushManagement({ canEdit, versions }: { canEdit: boolean; versions: string[] }) {
  const { showToast } = useToast();
  const [credentials, setCredentials] = useState<PushCredential[] | null>(null);
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [organizations, setOrganizations] = useState<PlatformOrganization[] | null>(null);
  const [reason, setReason] = useState("");
  const [filters, setFilters] = useState<{ app_version: string; inactive_days: string; platform: string }>({ app_version: "", inactive_days: "", platform: "" });
  const [matching, setMatching] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCredentials = useCallback(() => platformService.pushCredentials().then(rows => { setCredentials(rows); setExpiry(Object.fromEntries(rows.map(row => [row.id, row.credentials_expire_at ?? ""]))); }).catch(() => setCredentials([])), []);
  useEffect(() => { const timer = window.setTimeout(() => void loadCredentials(), 0); return () => window.clearTimeout(timer); }, [loadCredentials]);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await action(); showToast(success, "success"); } catch { showToast("Não foi possível concluir.", "error"); } finally { setBusy(false); }
  };
  const searchOrganizations = () => run(async () => setOrganizations((await platformService.organizations({ search: query.trim(), page_size: 10 })).results), "Busca concluída.");
  const toggle = (organization: PlatformOrganization) => run(async () => {
    const next = !(organization.push_enabled ?? true);
    const result = await platformService.pushOrganization(organization.id, next, reason);
    setOrganizations(current => current?.map(row => row.id === organization.id ? { ...row, push_enabled: result.push_enabled } : row) ?? null);
  }, "Push da organização atualizado.");
  const payload = () => ({ ...(filters.app_version ? { app_version: filters.app_version } : {}), ...(filters.platform ? { platform: filters.platform } : {}), ...(filters.inactive_days ? { inactive_days: Number(filters.inactive_days) } : {}) });
  const hasFilter = Object.keys(payload()).length > 0;

  return <>
    <section className="platform-card p-3 mb-3" aria-label="Credenciais do push"><h2 className="h6 fw-bold">Credenciais</h2>
      <p className="small text-muted">Os segredos nunca são exibidos. Registre a validade das credenciais que vencem (APNs, certificados, tokens); a equipe recebe um lembrete por e-mail 30 dias antes.</p>
      {!credentials ? <p className="small" role="status">Carregando…</p> : !credentials.length ? <p className="small text-muted mb-0">Nenhuma configuração salva; o canal usa as variáveis do ambiente.</p> :
        <div className="table-responsive"><table className="table table-sm align-middle mb-0"><thead><tr><th>Configuração</th><th>Segredos</th><th>Alterado</th><th>Validade</th></tr></thead><tbody style={tabular}>
          {credentials.map(row => { const left = row.credentials_expire_at ? daysUntil(row.credentials_expire_at) : null; return <tr key={row.id}>
            <td>{row.display_name}<div className="small text-muted">{row.provider_name} · {row.environment} · {row.is_enabled ? "ativa" : "inativa"}</div>{row.missing_fields.length > 0 && <div className="small text-danger">Faltam: {row.missing_fields.join(", ")}</div>}</td>
            <td className="small">{Object.keys(row.secrets).length ? Object.entries(row.secrets).map(([key, mask]) => `${key}: ${mask}`).join(" · ") : "—"}</td>
            <td className="small">{new Date(row.updated_at).toLocaleString("pt-BR")}{row.updated_by ? ` · ${row.updated_by}` : ""}</td>
            <td>{canEdit ? <form className="d-flex gap-2" onSubmit={event => { event.preventDefault(); void run(async () => { await platformService.updateIntegration(row.id, { credentials_expire_at: expiry[row.id] || null }); await loadCredentials(); }, "Validade registrada."); }}>
              <input type="date" className="form-control form-control-sm" aria-label={`Validade de ${row.display_name}`} value={expiry[row.id] ?? ""} onChange={event => setExpiry(current => ({ ...current, [row.id]: event.target.value }))}/>
              <button className="btn btn-sm btn-outline-secondary" disabled={busy}>Salvar</button></form> : row.credentials_expire_at ?? "—"}
              {left != null && left <= 30 && <div className={`small ${left < 0 ? "text-danger" : "text-warning"}`}>{left < 0 ? "Vencida" : `Vence em ${left} dia(s)`}</div>}</td>
          </tr>; })}
        </tbody></table></div>}
    </section>
    {canEdit && <section className="platform-card p-3 mb-3" aria-label="Push por organização"><h2 className="h6 fw-bold">Push por organização</h2>
      <p className="small text-muted">Desativar interrompe o push no aplicativo e no navegador para todos os usuários da organização; as notificações continuam no sistema. Para várias organizações, use as ações em lote em Organizações.</p>
      <form className="d-flex flex-wrap gap-2 mb-2" onSubmit={event => { event.preventDefault(); void searchOrganizations(); }}>
        <input className="form-control form-control-sm" style={{ maxWidth: 320 }} placeholder="Nome ou documento da organização" value={query} onChange={event => setQuery(event.target.value)} aria-label="Buscar organização"/>
        <input className="form-control form-control-sm" style={{ maxWidth: 320 }} placeholder="Motivo (obrigatório para desativar)" value={reason} onChange={event => setReason(event.target.value)} aria-label="Motivo"/>
        <button className="btn btn-sm btn-outline-secondary d-flex gap-2 align-items-center" disabled={busy || query.trim().length < 2}><Search size={14}/>Buscar</button>
      </form>
      {organizations?.map(row => <div key={row.id} className="d-flex flex-wrap align-items-center gap-2 border-top py-2 small"><strong>{row.name}</strong>
        <span className={(row.push_enabled ?? true) ? "text-success" : "text-danger"}>{(row.push_enabled ?? true) ? "Push ativo" : "Push desativado"}</span>
        <button className="btn btn-sm btn-outline-secondary ms-auto" disabled={busy || ((row.push_enabled ?? true) && !reason.trim())} onClick={() => void toggle(row)}>{(row.push_enabled ?? true) ? "Desativar" : "Ativar"}</button></div>)}
    </section>}
    {canEdit && <section className="platform-card p-3 mb-3" aria-label="Desativar tokens em massa"><h2 className="h6 fw-bold">Desativar tokens em massa</h2>
      <p className="small text-muted">Conte antes de confirmar. O aparelho volta a registrar o token ao abrir o app com sessão válida.</p>
      <div className="d-flex flex-wrap gap-2 align-items-end">
        <label className="small">Versão do app<select className="form-select form-select-sm" value={filters.app_version} onChange={event => { setMatching(null); setFilters(current => ({ ...current, app_version: event.target.value })); }}><option value="">Todas</option>{versions.map(version => <option key={version} value={version}>{version}</option>)}</select></label>
        <label className="small">Plataforma<select className="form-select form-select-sm" value={filters.platform} onChange={event => { setMatching(null); setFilters(current => ({ ...current, platform: event.target.value })); }}><option value="">Todas</option><option value="android">Android</option><option value="ios">iOS</option><option value="web">Navegador</option></select></label>
        <label className="small">Sem uso há (dias)<input type="number" min={1} className="form-control form-control-sm" value={filters.inactive_days} onChange={event => { setMatching(null); setFilters(current => ({ ...current, inactive_days: event.target.value })); }}/></label>
        <button className="btn btn-sm btn-outline-secondary" disabled={busy || !hasFilter} onClick={() => void run(async () => setMatching((await platformService.pushDevicesDeactivate(payload(), true)).matching ?? 0), "Contagem atualizada.")}>Contar</button>
        {matching != null && <button className="btn btn-sm btn-outline-danger" disabled={busy || !matching} onClick={() => { if (window.confirm(`Desativar ${matching} aparelho(s)?`)) void run(async () => { await platformService.pushDevicesDeactivate(payload(), false); setMatching(null); }, "Aparelhos desativados."); }}>Desativar {matching}</button>}
      </div>
    </section>}
  </>;
}
