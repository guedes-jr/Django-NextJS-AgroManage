"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, Pause, Play, RefreshCw, Search, Send, Smartphone } from "lucide-react";

import { useToast } from "@/components/ui/Toast";
import { PLATFORM_STAFF, platformService } from "@/services/platformApi";
import type { PlatformStaff, PushDiagnosis, PushOverview, PushVolume } from "@/types/platform";
import { PushManagement } from "./PushManagement";

const providerNames = { expo: "Expo Push (aplicativo)", web_push: "Web Push (navegador)" } as const;
const reasonText: Record<string, string> = {
  role_not_allowed: "Cargo sem canais externos (recebe só no sistema e no aplicativo)", alerts_disabled: "Alertas do sistema desativados no perfil",
  push_preference_off: "Preferência de push desligada", no_active_device: "Nenhum aparelho com push ativo",
};
const dateTime = (value: string | null | undefined) => value ? new Date(value).toLocaleString("pt-BR") : "—";
const tabular = { fontVariantNumeric: "tabular-nums" as const };

function Volume({ label, volume }: { label: string; volume: PushVolume }) {
  return <article className="platform-card p-3 h-100"><div className="small text-muted">{label}</div>
    <div className="d-flex flex-wrap gap-3 mt-1" style={tabular}>
      <span><strong>{volume.accepted}</strong> aceitos</span><span><strong>{volume.delivered}</strong> entregues ao FCM/APNs</span>
      <span className="text-danger"><strong>{volume.failed}</strong> falhas</span><span className="text-warning"><strong>{volume.unknown}</strong> incertos</span>
      <span className="text-muted"><strong>{volume.skipped}</strong> ignorados</span>
    </div>
    <div className="small mt-1">Taxa de entrega: <strong style={tabular}>{volume.delivery_rate == null ? "—" : `${volume.delivery_rate}%`}</strong></div>
  </article>;
}

export default function PushPanelPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<PushOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [diagnosis, setDiagnosis] = useState<PushDiagnosis[] | null>(null);
  const [staff] = useState<PlatformStaff | null>(() => {
    if (typeof window === "undefined") return null;
    try { const raw = localStorage.getItem(PLATFORM_STAFF); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const canEdit = ["platform_owner", "platform_admin"].includes(staff?.role ?? "");
  const load = useCallback(async () => {
    setFailed(false);
    try { setData(await platformService.pushOverview()); } catch { setFailed(true); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try { await action(); showToast(success, "success"); await load(); } catch { showToast("Não foi possível concluir.", "error"); } finally { setBusy(false); }
  };
  const search = async () => {
    setBusy(true);
    try { setDiagnosis(await platformService.pushDiagnosis(query.trim())); } catch { showToast("Informe ao menos 3 caracteres.", "error"); } finally { setBusy(false); }
  };
  const test = async (deviceId: string) => {
    setBusy(true);
    try {
      const result = await platformService.pushTest(deviceId);
      showToast(result.status === "sent" ? "Push de teste aceito pelo Expo." : `Push recusado: ${result.reason || result.detail}`, result.status === "sent" ? "success" : "error");
    } catch { showToast("Não foi possível enviar o teste.", "error"); } finally { setBusy(false); }
  };

  if (failed) return <div className="platform-card p-4" role="alert">Não foi possível carregar o painel de push. <button className="btn btn-link p-0" onClick={() => void load()}>Tentar novamente</button></div>;
  if (!data) return <div className="spinner-border text-success" role="status"><span className="visually-hidden">Carregando…</span></div>;
  return <>
    <div className="d-flex flex-wrap justify-content-between gap-3 mb-4">
      <div><div className="platform-label mb-2">Comunicação</div><h1 className="h2 fw-bold mb-1">Push</h1><p className="text-muted mb-0">Estado do canal, aparelhos e diagnóstico sem abrir os consoles do Expo, Firebase ou Apple.</p></div>
      <div className="d-flex gap-2 align-self-start">
        <button className="btn btn-outline-secondary btn-sm d-flex gap-2 align-items-center" disabled={busy} onClick={() => void load()}><RefreshCw size={14} />Atualizar</button>
        {canEdit && <button className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => void run(() => platformService.pushReceiptsNow(), "Resultados consultados.")}>Consultar resultados agora</button>}
      </div>
    </div>
    {data.alerts.map(alert => <div key={alert.code} className={`alert ${alert.severity === "critical" ? "alert-danger" : "alert-warning"} d-flex gap-2 align-items-center py-2`} role="alert"><AlertTriangle size={16} />{alert.message}</div>)}
    <div className="row g-3 mb-3">
      {data.providers.map(item => <div className="col-lg-6" key={item.provider}><article className="platform-card p-3 h-100">
        <div className="d-flex justify-content-between gap-2"><h2 className="h6 fw-bold mb-1">{providerNames[item.provider]}</h2><span className={`small fw-semibold ${item.paused ? "text-danger" : "text-success"}`}>{item.paused ? "Pausado" : "Ativo"}</span></div>
        <div className="small text-muted">Último aceito: {dateTime(item.last_accepted)} · Último confirmado: {dateTime(item.last_confirmed)}</div>
        {item.last_credential_error && <div className="small text-danger">Último erro de credencial: {item.last_credential_error.reason} ({dateTime(item.last_credential_error.created_at)})</div>}
        {canEdit && <button className="btn btn-sm btn-outline-secondary mt-2 d-flex gap-2 align-items-center" disabled={busy} onClick={() => void run(() => platformService.pushPause(item.provider, !item.paused), item.paused ? "Canal retomado." : "Canal pausado.")}>{item.paused ? <Play size={14} /> : <Pause size={14} />}{item.paused ? "Retomar" : "Pausar (emergência)"}</button>}
      </article></div>)}
    </div>
    <div className="row g-3 mb-3">
      <div className="col-lg-6"><Volume label="Últimas 24 horas" volume={data.volume.day} /></div>
      <div className="col-lg-6"><Volume label="Últimos 7 dias" volume={data.volume.week} /></div>
    </div>
    <div className="row g-3 mb-3">
      <div className="col-lg-6"><section className="platform-card p-3 h-100"><h2 className="h6 fw-bold">Entrega por plataforma (7 dias)</h2>
        <table className="table table-sm mb-0"><thead><tr><th>Plataforma</th><th className="text-end">Aceitos</th><th className="text-end">Entregues</th><th className="text-end">Falhas</th><th className="text-end">Taxa</th></tr></thead><tbody style={tabular}>
          {Object.entries(data.by_platform).map(([platform, row]) => <tr key={platform}><td>{platform === "ios" ? "iOS" : platform === "web" ? "Web" : "Android"}</td><td className="text-end">{row.accepted}</td><td className="text-end">{row.delivered}</td><td className="text-end">{row.failed}</td><td className="text-end">{row.delivery_rate == null ? "—" : `${row.delivery_rate}%`}</td></tr>)}
        </tbody></table>
        <p className="small text-muted mb-0 mt-2">Resultados pendentes: <strong style={tabular}>{data.pending_receipts.total}</strong>{data.pending_receipts.oldest ? ` · mais antigo de ${dateTime(data.pending_receipts.oldest)}` : ""}</p>
      </section></div>
      <div className="col-lg-6"><section className="platform-card p-3 h-100"><h2 className="h6 fw-bold">Erros (7 dias)</h2>
        {!data.errors.length ? <p className="small text-muted mb-0">Nenhum erro registrado.</p> : <ul className="list-unstyled mb-0">{data.errors.map(item => <li key={item.reason} className="py-2 border-top small"><strong>{item.reason}</strong> · <span style={tabular}>{item.total}</span>{item.explanation && <div className="text-muted">{item.explanation}</div>}{item.action && <div>Ação: {item.action}</div>}</li>)}</ul>}
      </section></div>
    </div>
    <section className="platform-card p-3 mb-3"><h2 className="h6 fw-bold">Aparelhos</h2>
      <div className="d-flex flex-wrap gap-4 small" style={tabular}>
        <span>Android ativos: <strong>{data.devices.active_by_platform.android ?? 0}</strong></span><span>iOS ativos: <strong>{data.devices.active_by_platform.ios ?? 0}</strong></span>
        <span>Navegadores ativos: <strong>{data.devices.browsers_active}</strong></span><span>Permissão negada: <strong>{data.devices.permission_denied}</strong></span>
      </div>
      <div className="row g-3 mt-1 small">
        <div className="col-md-4"><div className="text-muted">Por versão do app</div>{data.devices.active_by_version.map(item => <div key={item.app_version || "?"}>{item.app_version || "não informada"}: <strong>{item.total}</strong></div>)}</div>
        <div className="col-md-4"><div className="text-muted">Por organização</div>{data.devices.active_by_organization.map(item => <div key={item.organization__name}>{item.organization__name}: <strong>{item.total}</strong></div>)}</div>
        <div className="col-md-4"><div className="text-muted">Desativados (7 dias)</div>{Object.entries(data.devices.deactivated_last_week).map(([reason, total]) => <div key={reason}>{reason || "—"}: <strong>{total}</strong></div>)}</div>
      </div>
    </section>
    <section className="platform-card p-3 mb-3" aria-label="Diagnóstico por usuário"><h2 className="h6 fw-bold">Diagnóstico por usuário</h2>
      <form className="d-flex gap-2 mb-2" onSubmit={event => { event.preventDefault(); void search(); }}>
        <input className="form-control form-control-sm" placeholder="E-mail, nome ou organização" value={query} onChange={event => setQuery(event.target.value)} aria-label="Buscar usuário" />
        <button className="btn btn-sm btn-outline-secondary d-flex gap-2 align-items-center" disabled={busy || query.trim().length < 3}><Search size={14} />Buscar</button>
      </form>
      {diagnosis && !diagnosis.length && <p className="small text-muted mb-0">Nenhum usuário encontrado.</p>}
      {diagnosis?.map(item => <article key={item.user.id} className="border-top pt-2 mt-2 small">
        <strong>{item.user.email}</strong> · {item.user.role} · {item.user.organization}
        <div className={item.blocking_reasons.length ? "text-danger" : "text-success"}>{item.blocking_reasons.length ? item.blocking_reasons.map(reason => reasonText[reason] ?? reason).join(" · ") : "Elegível para push."}</div>
        {item.devices.map(device => <div key={device.id} className="d-flex flex-wrap align-items-center gap-2 mt-1"><Smartphone size={14} />{device.platform} {device.app_version} · {device.is_active ? "ativo" : `inativo (${device.deactivated_reason || "—"})`} · visto {dateTime(device.last_seen_at)}
          {canEdit && device.is_active && <button className="btn btn-sm btn-outline-secondary d-flex gap-1 align-items-center" disabled={busy} onClick={() => void test(device.id)}><Send size={12} />Enviar push de teste</button>}</div>)}
        {!!item.deliveries.length && <table className="table table-sm mt-2 mb-0"><thead><tr><th>Data</th><th>Canal</th><th>Categoria</th><th>Resultado</th><th>Motivo</th></tr></thead><tbody>
          {item.deliveries.map(delivery => <tr key={delivery.id}><td style={tabular}>{dateTime(delivery.created_at)}</td><td>{delivery.channel}</td><td>{delivery.category}</td><td>{delivery.status}</td><td>{delivery.last_error || "—"}</td></tr>)}
        </tbody></table>}
      </article>)}
    </section>
    <PushManagement canEdit={canEdit} versions={data.devices.active_by_version.map(item => item.app_version).filter(Boolean)}/>
    <section className="platform-card p-3"><h2 className="h6 fw-bold">Consoles e documentação</h2>
      <div className="d-flex flex-wrap gap-3 small">{data.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="d-flex gap-1 align-items-center">{link.label}<ExternalLink size={12} /></a>)}</div>
      <p className="small text-muted mb-0 mt-2">Para os links do projeto e das credenciais do EAS, preencha conta e projeto em Integrações → Expo Push.</p>
    </section>
  </>;
}
