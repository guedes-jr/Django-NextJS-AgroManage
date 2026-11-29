"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { CheckCircle2, ExternalLink, FlaskConical, History, Mail, Plug, Plus, Save, Star, XCircle } from "lucide-react";

import { useToast } from "@/components/ui/Toast";
import { PLATFORM_STAFF, platformService } from "@/services/platformApi";
import type {
  IntegrationCatalog, IntegrationConfigurationItem, IntegrationField, IntegrationOperationRow,
  IntegrationPayload, IntegrationProviderDescription, PlatformStaff,
} from "@/types/platform";

const healthText = { unknown: "Não verificado", healthy: "Disponível", error: "Com erro" } as const;
const statusTone: Record<string, string> = { sent: "text-success", delivered: "text-success", failed: "text-danger", unknown: "text-warning", skipped: "text-muted", pending: "text-muted" };
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR") : "—";

function applies(field: IntegrationField, options: Record<string, unknown>) {
  return Object.entries(field.depends_on).every(([key, values]) => {
    const selected = options[key];
    const list = Array.isArray(selected) ? selected : [selected];
    return list.some(value => values.includes(String(value)));
  });
}

function errorMessage(error: unknown) {
  if (isAxiosError(error)) {
    const data = error.response?.data as Record<string, unknown> | undefined;
    const detail = data?.error && typeof data.error === "object" ? (data.error as { detail?: unknown }).detail : data;
    if (detail && typeof detail === "object") {
      const missing = (detail as { missing_fields?: string[] }).missing_fields;
      if (missing?.length) return `Preencha: ${missing.join(", ")}.`;
      const first = Object.values(detail)[0];
      return Array.isArray(first) ? String(first[0]) : String(first);
    }
  }
  return "Não foi possível concluir. Atualize e tente novamente.";
}

export default function IntegrationsPage() {
  const { showToast } = useToast();
  const [catalog, setCatalog] = useState<IntegrationCatalog | null>(null);
  const [items, setItems] = useState<IntegrationConfigurationItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [purpose, setPurpose] = useState("");
  const [creating, setCreating] = useState(false);
  const [staff] = useState<PlatformStaff | null>(() => {
    if (typeof window === "undefined") return null;
    try { const raw = localStorage.getItem(PLATFORM_STAFF); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const canEdit = ["platform_owner", "platform_admin"].includes(staff?.role ?? "");
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [nextCatalog, nextItems] = await Promise.all([platformService.integrationCatalog(), platformService.integrations()]);
      setCatalog(nextCatalog); setItems(nextItems);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const replace = (next: IntegrationConfigurationItem) => setItems(current => {
    const exists = current.some(item => item.id === next.id);
    const updated = exists ? current.map(item => item.id === next.id ? next : item) : [...current, next];
    return next.is_default ? updated.map(item => item.id !== next.id && item.purpose === next.purpose && item.channel === next.channel && !item.organization && (item.purpose === "payments" || item.environment === next.environment) ? { ...item, is_default: false } : item) : updated;
  });
  const visible = items.filter(item => !purpose || item.purpose === purpose);

  if (failed) return <div className="platform-card p-4" role="alert">Não foi possível carregar as integrações. <button className="btn btn-link p-0" onClick={() => void load()}>Tentar novamente</button></div>;
  if (!catalog) return <div className="spinner-border text-success" role="status"><span className="visually-hidden">Carregando…</span></div>;
  return <>
    <div className="platform-page-header">
      <div><div className="platform-label">Gestão da plataforma</div><h1>Integrações</h1><p>Mensageria, e-mail, pagamentos e armazenamento em um só lugar. Sem configuração salva, cada canal usa as variáveis do servidor.</p></div>
      {canEdit && <div className="platform-actions"><button className="btn btn-success" onClick={() => setCreating(value => !value)}><Plus size={16} />Nova configuração</button></div>}
    </div>
    <div className="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Finalidade">
      <button className={`btn btn-sm ${purpose ? "btn-outline-secondary" : "btn-success"}`} onClick={() => setPurpose("")}>Todas</button>
      {catalog.purposes.map(item => <button key={item.value} className={`btn btn-sm ${purpose === item.value ? "btn-success" : "btn-outline-secondary"}`} onClick={() => setPurpose(item.value)}>{item.label}</button>)}
    </div>
    {creating && canEdit && <CreateForm catalog={catalog} onCreated={next => { replace(next); setCreating(false); showToast("Integração criada.", "success"); }} />}
    <div className="row g-3 mb-4">
      {visible.map(item => <div className="col-xl-6" key={item.id}><ConfigurationCard item={item} provider={catalog.providers.find(entry => entry.purpose === item.purpose && entry.provider === item.provider)} canEdit={canEdit} onSaved={replace} /></div>)}
      {!visible.length && <div className="col-12"><div className="platform-card p-4 text-center text-muted">Nenhuma configuração salva para esta finalidade. Os canais seguem as variáveis de ambiente do servidor.</div></div>}
    </div>
    <OperationHistory purposes={catalog.purposes} />
  </>;
}

function CreateForm({ catalog, onCreated }: { catalog: IntegrationCatalog; onCreated: (item: IntegrationConfigurationItem) => void }) {
  const [purpose, setPurpose] = useState(catalog.purposes[0]?.value ?? "");
  // Options chosen before the provider (e.g. payment methods): only providers supporting every choice are listed.
  const optionField = catalog.providers.filter(item => item.purpose === purpose).flatMap(item => item.fields).find(field => field.is_option && field.kind === "multiselect");
  const optionChoices = optionField ? Array.from(new Map(catalog.providers.filter(item => item.purpose === purpose).flatMap(item => item.fields.filter(field => field.key === optionField.key).flatMap(field => field.choices)).map(choice => [choice.value, choice])).values()) : [];
  const [chosen, setChosen] = useState<string[]>([]);
  const supports = (item: IntegrationCatalog["providers"][number]) => !optionField || chosen.every(value => item.fields.some(field => field.key === optionField.key && field.choices.some(choice => choice.value === value)));
  const providers = catalog.providers.filter(item => item.purpose === purpose && supports(item));
  const [provider, setProvider] = useState("");
  const [environment, setEnvironment] = useState("sandbox");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    try { onCreated(await platformService.createIntegration({ purpose, provider, environment, ...(optionField && chosen.length ? { options: { [optionField.key]: chosen } } : {}) })); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  };
  const toggleOption = (value: string) => { setProvider(""); setChosen(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]); };
  const managedAt = catalog.providers.find(item => item.purpose === purpose && item.managed_at)?.managed_at;
  return <section className="platform-card p-4 mb-4" aria-label="Nova configuração">
    {managedAt && <div className="mb-3"><label className="small fw-semibold">Finalidade<select className="form-select mt-1" value={purpose} onChange={event => { setPurpose(event.target.value); setProvider(""); setChosen([]); }}>{catalog.purposes.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <p className="small mt-2 mb-1">Os provedores desta finalidade ({catalog.providers.filter(item => item.purpose === purpose).map(item => item.display_name).join(", ")}) são configurados em <Link href={managedAt}>{managedAt}</Link>, com catálogo de modelos e roteamento. As tentativas aparecem no histórico de operações abaixo.</p>
      <div className="d-flex flex-wrap gap-3 small">{catalog.providers.filter(item => item.purpose === purpose).flatMap(item => item.links).map(link => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</div></div>}
    {!managedAt && <>
    {optionField && <fieldset className="mb-3"><legend className="small fw-semibold mb-1">{optionField.label} (escolha antes do provedor)</legend><div className="d-flex flex-wrap gap-3">
      {optionChoices.map(choice => <label key={choice.value} className="form-check"><input type="checkbox" className="form-check-input" checked={chosen.includes(choice.value)} onChange={() => toggleOption(choice.value)}/>{choice.label}</label>)}
    </div></fieldset>}
    <div className="row g-3 align-items-end">
      <label className="col-md-4"><span className="small fw-semibold">Finalidade</span><select className="form-select mt-1" value={purpose} onChange={event => { setPurpose(event.target.value); setProvider(""); setChosen([]); }}>{catalog.purposes.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label className="col-md-4"><span className="small fw-semibold">Provedor</span><select className="form-select mt-1" value={provider} onChange={event => setProvider(event.target.value)}><option value="">Selecione</option>{providers.map(item => <option key={item.provider} value={item.provider}>{item.display_name}</option>)}</select></label>
      <label className="col-md-2"><span className="small fw-semibold">Ambiente</span><select className="form-select mt-1" value={environment} onChange={event => setEnvironment(event.target.value)}><option value="sandbox">Homologação</option><option value="production">Produção</option></select></label>
      <div className="col-md-2"><button className="btn btn-success w-100" disabled={!provider || busy} onClick={() => void submit()}>Criar</button></div>
    </div>
    {!providers.length && <p className="small text-muted mt-2 mb-0">{optionField && chosen.length ? "Nenhum provedor atende todas as opções marcadas." : "Nenhum provedor disponível para esta finalidade ainda."}</p>}
    {error && <p className="small text-danger mt-2 mb-0" role="alert">{error}</p>}
    </>}
  </section>;
}

function FieldInput({ field, value, secretMask, onChange, disabled, prefix }: { field: IntegrationField; value: unknown; secretMask?: string; onChange: (value: unknown) => void; disabled: boolean; prefix: string }) {
  const id = `integration-${prefix}-${field.key}`;
  const label = <span className="small fw-semibold">{field.label}{field.required ? "" : " (opcional)"}</span>;
  if (field.kind === "multiselect") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return <fieldset className="mb-3"><legend className="small fw-semibold mb-1">{field.label}</legend><div className="d-flex flex-wrap gap-3">{field.choices.map(choice => <label key={choice.value} className="form-check"><input type="checkbox" className="form-check-input" disabled={disabled} checked={selected.includes(choice.value)} onChange={event => onChange(event.target.checked ? [...selected, choice.value] : selected.filter(item => item !== choice.value))} />{choice.label}</label>)}</div>{field.help && <small className="text-muted">{field.help}</small>}</fieldset>;
  }
  if (field.kind === "select") return <label className="d-block mb-3" htmlFor={id}>{label}<select id={id} className="form-select mt-1" disabled={disabled} value={String(value ?? field.default ?? "")} onChange={event => onChange(event.target.value)}>{field.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>;
  if (field.kind === "secret") return <label className="d-block mb-3" htmlFor={id}>{label}<input id={id} className="form-control mt-1" type="password" autoComplete="new-password" disabled={disabled} value={String(value ?? "")} placeholder={secretMask ? `Configurado (${secretMask}) — preencha para substituir` : "Não configurado"} onChange={event => onChange(event.target.value)} />{field.help && <small className="text-muted">{field.help}</small>}</label>;
  return <label className="d-block mb-3" htmlFor={id}>{label}<input id={id} className="form-control mt-1" type={field.kind === "number" ? "number" : field.kind === "email" ? "email" : field.kind === "url" ? "url" : "text"} disabled={disabled} value={String(value ?? "")} placeholder={field.default != null ? String(field.default) : ""} onChange={event => onChange(event.target.value)} />{field.help && <small className="text-muted">{field.help}</small>}</label>;
}

function ConfigurationCard({ item, provider, canEdit, onSaved }: { item: IntegrationConfigurationItem; provider?: IntegrationProviderDescription; canEdit: boolean; onSaved: (item: IntegrationConfigurationItem) => void }) {
  const { showToast } = useToast();
  const [options, setOptions] = useState<Record<string, unknown>>(item.options);
  const [settings, setSettings] = useState<Record<string, unknown>>(item.settings);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [testTo, setTestTo] = useState("");
  const fields = useMemo(() => provider?.fields ?? [], [provider]);
  const optionFields = fields.filter(field => field.is_option);
  const valueFields = fields.filter(field => !field.is_option && applies(field, options));
  const disabled = !canEdit || busy;
  const run = async (action: () => Promise<IntegrationConfigurationItem>, success: string) => {
    setBusy(true); setMessage("");
    try { const next = await action(); onSaved(next); setSecrets({}); showToast(success, "success"); }
    catch (cause) { setMessage(errorMessage(cause)); }
    finally { setBusy(false); }
  };
  const save = (extra: IntegrationPayload = {}) => run(() => platformService.updateIntegration(item.id, {
    options, settings: Object.fromEntries(Object.entries(settings).filter(([key]) => valueFields.some(field => field.key === key && field.kind !== "secret"))),
    secrets: Object.fromEntries(Object.entries(secrets).filter(([, value]) => value.trim())), ...extra,
  }), "Integração atualizada.");
  const test = async () => {
    setBusy(true); setMessage("");
    try { const result = await platformService.testIntegration(item.id); onSaved(result.configuration); setMessage(result.message); }
    catch (cause) { setMessage(errorMessage(cause)); }
    finally { setBusy(false); }
  };
  const sendTest = async () => {
    setBusy(true); setMessage("");
    try { const result = await platformService.sendIntegrationTestEmail(item.id, testTo.trim()); setMessage(result.message); }
    catch (cause) { setMessage(errorMessage(cause)); }
    finally { setBusy(false); }
  };
  const HealthIcon = item.health.status === "healthy" ? CheckCircle2 : item.health.status === "error" ? XCircle : FlaskConical;
  return <article className="platform-card p-4 h-100" aria-busy={busy}>
    <header className="d-flex justify-content-between gap-3 mb-3">
      <div className="d-flex gap-3"><span className="platform-icon"><Plug size={20} /></span><div><div className="small text-muted">{item.purpose_display}{item.channel && item.channel !== item.purpose ? ` · ${item.channel}` : ""}</div><h2 className="h5 fw-bold mb-1">{item.display_name}</h2><div className="small"><code>{item.provider}</code> · {item.environment_display}{item.organization ? ` · ${item.organization.name}` : ""}</div></div></div>
      <div className="d-flex flex-column align-items-end gap-1">{item.is_default && <span className="platform-status active"><Star size={12} /> Padrão</span>}<span className={`small fw-semibold ${item.is_enabled ? "text-success" : "text-muted"}`}>{item.is_enabled ? "Habilitada" : "Desabilitada"}</span></div>
    </header>
    <p className={`small d-flex gap-2 align-items-center ${item.health.status === "error" ? "text-danger" : "text-muted"}`}><HealthIcon size={15} />{healthText[item.health.status]}{item.health.message ? ` — ${item.health.message}` : ""}{item.health.checked_at ? ` (${dateTime(item.health.checked_at)})` : ""}</p>
    {!item.ready && <p className="small text-warning">Campos pendentes: {item.missing_fields.join(", ")}.</p>}
    {!provider && <p className="small text-danger">Provedor não disponível nesta versão.</p>}
    {optionFields.map(field => <FieldInput key={field.key} prefix={item.id} field={field} value={options[field.key]} disabled={disabled} onChange={value => setOptions(current => ({ ...current, [field.key]: value }))} />)}
    {valueFields.map(field => field.kind === "secret"
      ? <div key={field.key} className="d-flex gap-2 align-items-end"><div className="flex-grow-1"><FieldInput prefix={item.id} field={field} value={secrets[field.key]} secretMask={item.secrets[field.key]} disabled={disabled} onChange={value => setSecrets(current => ({ ...current, [field.key]: String(value) }))} /></div>{canEdit && item.secrets[field.key] && <button type="button" className="btn btn-sm btn-outline-danger mb-3" disabled={busy} onClick={() => void save({ clear_secrets: [field.key] })}>Remover</button>}</div>
      : <FieldInput key={field.key} prefix={item.id} field={field} value={settings[field.key]} disabled={disabled} onChange={value => setSettings(current => ({ ...current, [field.key]: value }))} />)}
    {canEdit && <div className="d-flex flex-wrap gap-2 mb-2">
      <button className="btn btn-success btn-sm d-flex gap-2 align-items-center" disabled={busy} onClick={() => void save()}><Save size={14} />Salvar</button>
      <button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => void save({ is_enabled: !item.is_enabled, ...(item.is_enabled ? { is_default: false } : {}) })}>{item.is_enabled ? "Desabilitar" : "Habilitar"}</button>
      {!item.is_default && !item.organization && <button className="btn btn-outline-dark btn-sm" disabled={busy || !item.is_enabled} onClick={() => void save({ is_default: true })}>Definir como padrão</button>}
      <button className="btn btn-outline-secondary btn-sm d-flex gap-2 align-items-center" disabled={busy} onClick={() => void test()}><FlaskConical size={14} />Testar conexão</button>
    </div>}
    {canEdit && item.purpose === "email" && <div className="d-flex gap-2 mb-2"><input className="form-control form-control-sm" type="email" placeholder="E-mail para o teste" value={testTo} onChange={event => setTestTo(event.target.value)} aria-label="E-mail para o teste" /><button className="btn btn-outline-secondary btn-sm d-flex gap-2 align-items-center text-nowrap" disabled={busy || !testTo.trim()} onClick={() => void sendTest()}><Mail size={14} />Enviar teste</button></div>}
    {message && <p className="small mb-2" role="status">{message}</p>}
    {!!item.links.length && <div className="d-flex flex-wrap gap-3 small">{item.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="d-flex gap-1 align-items-center">{link.label}<ExternalLink size={12} /></a>)}</div>}
  </article>;
}

function OperationHistory({ purposes }: { purposes: { value: string; label: string }[] }) {
  const [rows, setRows] = useState<IntegrationOperationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState({ purpose: "", status: "" });
  useEffect(() => {
    let active = true;
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
    platformService.integrationOperations(params).then(next => { if (active) { setRows(next); setFailed(false); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [filters]);
  return <section className="platform-card p-4" aria-label="Histórico de operações">
    <div className="d-flex flex-wrap justify-content-between gap-2 mb-3"><h2 className="h5 fw-bold mb-0 d-flex gap-2 align-items-center"><History size={18} />Histórico de operações</h2>
      <div className="d-flex gap-2">
        <select className="form-select form-select-sm" aria-label="Filtrar finalidade" value={filters.purpose} onChange={event => setFilters(current => ({ ...current, purpose: event.target.value }))}><option value="">Todas as finalidades</option>{purposes.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        <select className="form-select form-select-sm" aria-label="Filtrar resultado" value={filters.status} onChange={event => setFilters(current => ({ ...current, status: event.target.value }))}><option value="">Todos os resultados</option><option value="sent">Aceita</option><option value="delivered">Confirmada</option><option value="failed">Falhou</option><option value="unknown">Incerta</option><option value="skipped">Ignorada</option><option value="pending">Pendente</option></select>
      </div>
    </div>
    {failed ? <p className="text-danger small mb-0" role="alert">Não foi possível carregar o histórico.</p>
      : rows === null ? <p className="text-muted small mb-0">Carregando…</p>
      : !rows.length ? <p className="text-muted small mb-0">Nenhuma operação registrada com esses filtros.</p>
      : <div className="table-responsive"><table className="table table-sm align-middle mb-0"><thead><tr><th>Data</th><th>Provedor</th><th>Operação</th><th>Resultado</th><th>Motivo</th><th>Organização</th><th className="text-end">Tempo</th></tr></thead><tbody>
        {rows.map(row => <tr key={row.id}><td className="text-nowrap" style={{ fontVariantNumeric: "tabular-nums" }}>{dateTime(row.created_at)}</td><td><code>{row.provider}</code>{row.channel ? <small className="d-block text-muted">{row.channel}</small> : null}</td><td>{row.operation}</td><td className={statusTone[row.status] ?? ""}>{row.status_display}</td><td><span title={row.detail}>{row.reason || "—"}</span></td><td>{row.organization?.name ?? "—"}</td><td className="text-end" style={{ fontVariantNumeric: "tabular-nums" }}>{row.latency_ms != null ? `${row.latency_ms} ms` : "—"}</td></tr>)}
      </tbody></table></div>}
  </section>;
}
