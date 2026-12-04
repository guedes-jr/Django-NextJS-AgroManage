"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, CloudUpload, Database, Lightbulb, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { apiClient } from "@/services/api";

type Run = { id: string; status: "queued" | "generating" | "transferring" | "verifying" | "verified" | "failed" | "expired"; trigger: string; error_stage: string; error_code: string; size: number | null; destination: string; created_at: string; verified_at: string | null; records: number | null };
type Overview = {
  policy: { enabled: boolean; frequency: "daily" | "weekly"; hour: number; weekday: number; retention: number };
  storage?: { verified_count: number; verified_bytes: number };
  destination: string | null; next_run_at: string | null; last_verified: Run | null; runs: Run[]; alerts: { code: string; severity: string }[];
};
const PAGE_SIZE = 5;
const ERRORS = new Set(["key_unavailable", "destination_not_configured", "quota_exceeded", "timeout", "checksum_mismatch", "rate_limited"]);
const TONE: Record<Run["status"], string> = { verified: "success", failed: "danger", expired: "secondary", queued: "info", generating: "info", transferring: "info", verifying: "info" };

/** Settings → Backup (administrator): last verified copy, next run and history of the own organization.
 * Destination, credentials and retention stay with the platform (backend apps/backups). */
export function BackupPanel() {
  const { t, language } = useOrganizationLocale();
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const load = useCallback(() => apiClient.get<Overview>("/organizations/me/backup/").then(({ data }) => { setData(data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { void load(); }, [load]);
  const save = async (patch: Partial<Overview["policy"]>) => {
    setSaving(true); setMessage(null);
    try { const { data } = await apiClient.patch<Overview>("/organizations/me/backup/", patch); setData(data); setMessage(t("backup.saved")); }
    catch { setMessage(t("backup.saveFailed")); }
    finally { setSaving(false); }
  };
  const runNow = async () => {
    setSaving(true); setMessage(null);
    try { await apiClient.post("/organizations/me/backup/run/"); await load(); setMessage(t("backup.queued")); }
    catch { setMessage(t("backup.saveFailed")); }
    finally { setSaving(false); }
  };
  const when = (value: string | null) => (value ? new Date(value).toLocaleString(language) : "—");
  const size = (value: number | null) => (value == null ? "—" : `${(value / 1024 / 1024).toLocaleString(language, { maximumFractionDigits: 1 })} MB`);
  const weekdays = Array.from({ length: 7 }, (_, index) => new Date(2024, 0, 1 + index).toLocaleDateString(language, { weekday: "long" }));

  if (failed) return <div className="alert alert-danger" role="alert">{t("backup.loadFailed")} <button type="button" className="btn btn-link btn-sm p-0" onClick={() => void load()}>{t("qr.retry")}</button></div>;
  if (!data) return <p role="status">{t("qr.loading")}</p>;
  const policy = data.policy;
  const pages = Math.max(1, Math.ceil(data.runs.length / PAGE_SIZE));
  const page = Math.min(pageIndex, pages - 1);
  const runs = data.runs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  return <div className="backup-dashboard">
    {data.alerts.map(alert => <div key={alert.code} className={`alert ${alert.severity === "critical" ? "alert-danger" : "alert-warning"} py-2 mb-0`} role="alert">{t(`backup.alert.${alert.code}` as TranslationKey)}</div>)}
    <section className="subscription-overview backup-overview" aria-label={t("settings.tabs.backup")}>
      <div className="subscription-overview-item">
        <span className="backup-icon" data-enabled={policy.enabled}><ShieldCheck size={22} aria-hidden="true"/></span>
        <div><strong>{t(policy.enabled ? "backup.enabled" : "backup.disabled")}</strong>
          {policy.enabled && <span>{t("backup.next")}: {when(data.next_run_at)}</span>}</div>
      </div>
      <div className="subscription-overview-item">
        <span className="backup-icon"><CalendarDays size={22} aria-hidden="true"/></span>
        <div><span>{t("backup.lastVerified")}</span><strong className="tabular-nums">{data.last_verified ? when(data.last_verified.verified_at) : t("backup.none")}</strong></div>
      </div>
      <button type="button" className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" disabled={saving || !data.destination} onClick={() => void runNow()}>
        <RefreshCw size={16} aria-hidden="true"/>{t("backup.runNow")}
      </button>
    </section>
    {message && <p className="small mb-0" role="status">{message}</p>}
    <div className="backup-dashboard-grid">
      <section className="subscription-dashboard-card" aria-labelledby="backup-history-title">
        <header className="subscription-dashboard-heading"><Clock3 size={21} aria-hidden="true"/><h2 id="backup-history-title">{t("backup.history")}</h2></header>
        {runs.length ? <>
          <div className="table-responsive backup-history-table" tabIndex={0} role="region" aria-labelledby="backup-history-title">
            <table className="table table-sm align-middle mb-0">
              <thead><tr><th scope="col">{t("backup.date")}</th><th scope="col">{t("backup.type")}</th><th scope="col">{t("backup.status")}</th><th scope="col">{t("backup.size")}</th><th scope="col">{t("backup.details")}</th></tr></thead>
              <tbody>{runs.map(run => {
                const manual = run.trigger === "manual";
                const TriggerIcon = manual ? Zap : CloudUpload;
                const error = run.error_code && `${t(`backup.stage.${run.error_stage || "generate"}` as TranslationKey)}: ${t(`backup.error.${ERRORS.has(run.error_code) ? run.error_code : "other"}` as TranslationKey)}`;
                return <tr key={run.id}>
                  <td className="tabular-nums"><time dateTime={run.created_at}>{when(run.created_at)}</time></td>
                  <td><span className="backup-trigger"><TriggerIcon size={16} aria-hidden="true"/>{t(manual ? "backup.manual" : "backup.scheduled")}</span></td>
                  <td><span className={`badge rounded-pill text-bg-${TONE[run.status]}`}>{t(`backup.status.${run.status}`)}</span></td>
                  <td className="tabular-nums">{size(run.size)}</td>
                  <td><details>
                    <summary>{t("backup.details")}</summary>
                    <div className="small py-1">
                      <div>{t("backup.destination")}: {run.destination || "—"}</div>
                      {error && <div>{error}</div>}
                    </div>
                  </details></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          {pages > 1 && <nav className="backup-pagination" aria-label={t("backup.history")}>
            <button type="button" className="btn btn-outline-secondary btn-sm" aria-label={t("cards.previous")} disabled={page === 0} onClick={() => setPageIndex(page - 1)}><ChevronLeft size={17} aria-hidden="true"/></button>
            <span className="badge text-bg-success" aria-live="polite">{page + 1} / {pages}</span>
            <button type="button" className="btn btn-outline-secondary btn-sm" aria-label={t("cards.next")} disabled={page + 1 === pages} onClick={() => setPageIndex(page + 1)}><ChevronRight size={17} aria-hidden="true"/></button>
          </nav>}
        </> : <p className="settings-note mb-0">{t("backup.empty")}</p>}
      </section>
      <div className="backup-dashboard-aside">
        <section className="subscription-dashboard-card">
          <header className="subscription-dashboard-heading"><Database size={20} aria-hidden="true"/><h2>{t("backup.storage")}</h2></header>
          <div className="backup-storage">
            <div><strong className="tabular-nums">{size(data.storage?.verified_bytes ?? null)}</strong><span>{t("backup.verifiedSize")}</span></div>
            <div><strong className="tabular-nums">{data.storage?.verified_count ?? "—"}</strong><span>{t("backup.verifiedCount")}</span></div>
          </div>
          <p className="settings-note mb-0">{t("backup.retention", { count: String(policy.retention) })}</p>
        </section>
        <section className="subscription-dashboard-card backup-policy">
          <header className="subscription-dashboard-heading">
            <ShieldCheck size={20} aria-hidden="true"/><h2><label htmlFor="backup-enabled">{t("backup.automatic")}</label></h2>
            <div className="form-check form-switch ms-auto mb-0">
              <input id="backup-enabled" role="switch" className="form-check-input" type="checkbox" checked={policy.enabled} disabled={saving} onChange={event => void save({ enabled: event.target.checked })}/>
            </div>
          </header>
          <div className="backup-policy-fields">
            <label><span>{t("backup.frequency")}</span><select className="form-select" value={policy.frequency} disabled={saving} onChange={event => void save({ frequency: event.target.value as "daily" | "weekly" })}>
              <option value="daily">{t("backup.daily")}</option><option value="weekly">{t("backup.weekly")}</option></select></label>
            {policy.frequency === "weekly" && <label><span>{t("backup.weekday")}</span><select className="form-select" value={policy.weekday} disabled={saving} onChange={event => void save({ weekday: Number(event.target.value) })}>
              {weekdays.map((label, index) => <option key={index} value={index}>{label}</option>)}</select></label>}
            <label><span>{t("backup.hour")}</span><select className="form-select tabular-nums" value={policy.hour} disabled={saving} onChange={event => void save({ hour: Number(event.target.value) })}>
              {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{`${String(hour).padStart(2, "0")}:00`}</option>)}</select></label>
          </div>
          <p className="settings-note mb-0">{t("backup.destination")}: {data.destination ?? t("backup.noDestination")}</p>
        </section>
        <section className="subscription-dashboard-card backup-tip">
          <header className="subscription-dashboard-heading"><Lightbulb size={20} aria-hidden="true"/><h2>{t("backup.tipTitle")}</h2></header>
          <p className="settings-note mb-0">{t("backup.tip")}</p>
        </section>
      </div>
    </div>
  </div>;
}
