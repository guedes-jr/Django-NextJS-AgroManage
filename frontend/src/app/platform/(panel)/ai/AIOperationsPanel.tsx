"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, PlayCircle, XCircle } from "lucide-react";

import { platformService } from "@/services/platformApi";
import type { PlatformAIOperations, PlatformAIRate, PlatformAITestResult } from "@/types/platform";
import styles from "./page.module.css";

const number = new Intl.NumberFormat("pt-BR");
const FLOW_LABEL = { assistant: "Assistente Rural", support: "Suporte" } as const;
const REASON_LABEL: Record<string, string> = {
  not_configured: "Sem configuração", provider_error: "Erro do provedor", timeout: "Tempo esgotado",
  internal_error: "Erro interno", blocked: "Bloqueada", other: "Outros",
};
const SOURCE_LABEL = { panel: "Painel", environment: "Ambiente" } as const;
const HEALTH_LABEL: Record<string, string> = { healthy: "Disponível", degraded: "Instável", unavailable: "Indisponível", unknown: "Não verificado" };
const dateTime = (value: string | null | undefined) => (value ? new Date(value).toLocaleString("pt-BR") : "—");
const seconds = (ms: number | null | undefined) => (ms == null ? "—" : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`);
const rate = (value: PlatformAIRate) => (value.rate == null ? "—" : `${value.rate.toLocaleString("pt-BR")}%`);
const usd = (value: number | null | undefined) => (value == null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: 4 }));

/** First fold of /platform/ai: is it working now, why not, and what to do (plan section 14.3). */
export function AIOperationsPanel({ operations, catalogAlerts, canEdit, onTested }: {
  operations: PlatformAIOperations;
  catalogAlerts: PlatformAIOperations["alerts"];
  canEdit: boolean;
  onTested: () => void;
}) {
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<PlatformAITestResult | null>(null);
  const [testError, setTestError] = useState("");
  const runTest = async () => {
    setTesting(true); setTestError("");
    try { setTest(await platformService.aiTestNow()); onTested(); }
    catch { setTestError("Não foi possível executar o teste."); }
    finally { setTesting(false); }
  };
  const alerts = [...operations.alerts, ...catalogAlerts];
  const plan = operations.routing_plan;

  return <>
    <section className={styles.operationSummary} aria-label="Alertas do Assistente IA">
      {alerts.length ? alerts.map(alert => <div key={alert.code} data-severity={alert.severity}><AlertTriangle size={17}/><span>{alert.message}</span></div>)
        : <div className={styles.empty}><CheckCircle2 size={18}/>Nenhum alerta operacional agora.</div>}
    </section>

    {operations.flows.map(flow => <section key={flow.flow} className={styles.panel}>
      <header className={styles.panelHeader}><div><small>Estado operacional</small><h2>{FLOW_LABEL[flow.flow]}</h2></div>
        {flow.flow === "support" && <span className={styles.privacy}>IA do suporte {operations.support.ai_enabled ? "ativa" : "desativada"} · limite de {operations.support.daily_question_limit} perguntas/dia</span>}
      </header>
      <div className={styles.operationStats} style={{ padding: 14 }}>
        <article><small>Última resposta concluída</small><strong>{flow.last_answer ? dateTime(flow.last_answer.at) : "Nenhuma"}</strong><span>{flow.last_answer ? `${flow.last_answer.provider} · ${flow.last_answer.model}` : "—"}</span></article>
        <article><small>Taxa de sucesso</small><strong>{rate(flow.success.day)}</strong><span>1 h {rate(flow.success.hour)} · 7 dias {rate(flow.success.week)} · {number.format(flow.success.day.total)} perguntas em 24 h</span></article>
        <article><small>Latência (24 h)</small><strong>p50 {seconds(flow.latency_ms.p50)}</strong><span>p95 {seconds(flow.latency_ms.p95)} · {number.format(flow.latency_ms.sample)} respostas</span></article>
        <article><small>Sem resposta (7 dias)</small><strong>{number.format(Object.values(flow.unanswered).reduce((sum, value) => sum + value, 0))}</strong>
          <span>{Object.entries(flow.unanswered).filter(([, value]) => value).map(([reason, value]) => `${REASON_LABEL[reason] ?? reason} ${value}`).join(" · ") || "Nenhuma"}</span></article>
      </div>
    </section>)}

    <section className={styles.panel}>
      <header className={styles.panelHeader}><div><small>Roteamento efetivo</small><h2>Modelos tentados agora</h2></div>
        {canEdit && <button className={styles.syncButton} onClick={() => void runTest()} disabled={testing}>{testing ? <LoaderCircle className={styles.spin} size={15}/> : <PlayCircle size={15}/>}Testar agora</button>}
      </header>
      <div style={{ padding: "12px 16px", fontSize: ".64rem" }}>
        <p style={{ margin: "0 0 8px" }}>Até {plan.max_attempts} tentativa(s) dentro de {plan.total_timeout_seconds} s por pergunta; uma tentativa não começa com menos de {plan.min_attempt_seconds} s restantes.</p>
        {plan.candidates.length ? <ol style={{ margin: 0, paddingLeft: 18 }}>{plan.candidates.map(item => <li key={`${item.provider}-${item.model}`}><code>{item.model}</code> · {item.provider} · {item.is_free ? "gratuito" : "pago"}</li>)}</ol>
          : <p style={{ color: "#b7353d" }}>Nenhum modelo elegível: sincronize o catálogo e escolha um modelo principal.</p>}
        {testError && <p role="alert" style={{ color: "#b7353d", marginTop: 8 }}>{testError}</p>}
        {test && <div role="status" style={{ marginTop: 10 }}>
          <p style={{ margin: "0 0 4px", fontWeight: 700 }}>{test.ok ? <><CheckCircle2 size={14}/> Resposta em {seconds(test.latency_ms)} por {test.provider} · {test.model}</> : <><XCircle size={14}/> Falhou: {REASON_LABEL[test.reason ?? ""] ?? test.reason} — {test.detail}</>}</p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{test.attempts.map((attempt, index) => <li key={index}><code>{attempt.model}</code> · {attempt.provider} · {attempt.status}{attempt.error ? ` (${attempt.error})` : ""}{attempt.latency_ms != null ? ` · ${seconds(attempt.latency_ms)}` : ""}</li>)}</ul>
        </div>}
      </div>
    </section>

    <section className={styles.panel}>
      <header className={styles.panelHeader}><div><small>Últimos 7 dias</small><h2>Provedores e falhas por modelo</h2></div><span className={styles.privacy}>Mensagens de erro não são exibidas, só o código</span></header>
      <div className={styles.tableWrap}><table className={styles.usageTable}><thead><tr><th>Provedor</th><th>Credencial</th><th>Saúde (respostas reais)</th><th>Moderação</th><th>Saldo da chave</th></tr></thead><tbody>
        {operations.providers.map(row => <tr key={row.provider}><td><strong>{row.name}</strong>{row.is_default && <small className={styles.tableNote}>Padrão</small>}{!row.is_enabled && <small className={styles.tableNote}>Desabilitado</small>}</td>
          <td>{row.credential_source ? SOURCE_LABEL[row.credential_source] : <span style={{ color: "#b7353d" }}>Ausente</span>}</td>
          <td>{HEALTH_LABEL[row.health] ?? row.health}<small className={styles.tableNote}>{row.health_message || "—"} · {dateTime(row.health_checked_at)}</small></td>
          <td>{row.moderation === "provider" ? "Do provedor" : "Somente local"}</td>
          <td>{row.key_info ? <>{usd(row.key_info.limit_remaining)} restantes<small className={styles.tableNote}>uso {usd(row.key_info.usage)} · limite {row.key_info.limit == null ? "sem limite" : usd(row.key_info.limit)}</small></> : "—"}</td></tr>)}
      </tbody></table></div>
      <div className={styles.tableWrap}><table className={styles.usageTable}><thead><tr><th>Modelo / Provedor</th><th>Tentativas</th><th>Com erro</th><th>Códigos</th><th>Último erro</th></tr></thead><tbody>
        {operations.failures.map(row => <tr key={`${row.provider}-${row.model}`}><td><code>{row.model}</code><small className={styles.tableNote}>{row.provider}</small></td><td>{number.format(row.attempts)}</td><td>{number.format(row.errors)} ({row.error_rate.toLocaleString("pt-BR")}%)</td>
          <td>{Object.entries(row.codes).map(([code, count]) => `${code}: ${count}`).join(" · ") || "—"}</td><td>{row.last_error ? `${row.last_error.code} · ${dateTime(row.last_error.at)}` : "—"}</td></tr>)}
      </tbody></table>{!operations.failures.length && <div className={styles.empty}>Nenhuma tentativa registrada nos últimos 7 dias.</div>}</div>
    </section>

    {operations.quality.length > 0 && <section className={styles.panel}>
      <header className={styles.panelHeader}><div><small>Últimos 30 dias</small><h2>Qualidade por modelo</h2></div><span className={styles.privacy}>Só os números, sem comentários</span></header>
      <div className={styles.tableWrap}><table className={styles.usageTable}><thead><tr><th>Modelo / Provedor</th><th>Avaliações</th><th>Úteis</th></tr></thead><tbody>
        {operations.quality.map(row => <tr key={`${row.provider}-${row.model}`}><td><code>{row.model}</code><small className={styles.tableNote}>{row.provider}</small></td><td>{number.format(row.total)}</td><td>{row.helpful_rate == null ? "—" : `${row.helpful_rate.toLocaleString("pt-BR")}%`}</td></tr>)}
      </tbody></table></div>
    </section>}
  </>;
}
