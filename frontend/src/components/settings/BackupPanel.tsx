"use client";

import { useCallback, useEffect, useState } from "react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { apiClient } from "@/services/api";

type Run = { id: string; status: "queued" | "generating" | "transferring" | "verifying" | "verified" | "failed" | "expired"; trigger: string; error_stage: string; error_code: string; size: number | null; destination: string; created_at: string; verified_at: string | null; records: number | null };
type Overview = {
  policy: { enabled: boolean; frequency: "daily" | "weekly"; hour: number; weekday: number; retention: number };
  destination: string | null; next_run_at: string | null; last_verified: Run | null; runs: Run[]; alerts: { code: string; severity: string }[];
};
const tabular = { fontVariantNumeric: "tabular-nums" as const };
const ERRORS = new Set(["key_unavailable", "destination_not_configured", "quota_exceeded", "timeout", "checksum_mismatch", "rate_limited"]);
const TONE: Record<Run["status"], string> = { verified: "success", failed: "danger", expired: "secondary", queued: "info", generating: "info", transferring: "info", verifying: "info" };

/** Settings → Backup (administrator): last verified copy, next run and history of the own organization.
 * Destination, credentials and retention stay with the platform (backend apps/backups). */
export function BackupPanel() {
  const { t, language } = useOrganizationLocale();
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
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
  return <div className="d-flex flex-column gap-3">
    {data.alerts.map(alert => <div key={alert.code} className={`alert ${alert.severity === "critical" ? "alert-danger" : "alert-warning"} py-2 mb-0`} role="alert">{t(`backup.alert.${alert.code}` as TranslationKey)}</div>)}
    <div className="dashboard-card p-3">
      <p className="small text-muted mb-1">{t("backup.lastVerified")}</p>
      <p className="fw-bold mb-1" style={{ fontSize: 17, ...tabular }}>{data.last_verified ? when(data.last_verified.verified_at) : t("backup.none")}</p>
      <p className="small mb-0" style={tabular}>{t("backup.next")}: {policy.enabled ? when(data.next_run_at) : t("backup.off")} · {t("backup.destination")}: {data.destination ?? t("backup.noDestination")} · {t("backup.retention").replace("{count}", String(policy.retention))}</p>
    </div>
    <div className="dashboard-card p-3 d-flex flex-wrap gap-3 align-items-end">
      <div className="form-check form-switch">
        <input id="backup-enabled" className="form-check-input" type="checkbox" checked={policy.enabled} disabled={saving} onChange={event => void save({ enabled: event.target.checked })}/>
        <label htmlFor="backup-enabled" className="form-check-label fw-semibold">{t("backup.enabled")}</label>
      </div>
      <label><span className="small fw-semibold">{t("backup.frequency")}</span><select className="form-select mt-1" value={policy.frequency} disabled={saving} onChange={event => void save({ frequency: event.target.value as "daily" | "weekly" })}>
        <option value="daily">{t("backup.daily")}</option><option value="weekly">{t("backup.weekly")}</option></select></label>
      {policy.frequency === "weekly" && <label><span className="small fw-semibold">{t("backup.weekday")}</span><select className="form-select mt-1" value={policy.weekday} disabled={saving} onChange={event => void save({ weekday: Number(event.target.value) })}>
        {weekdays.map((label, index) => <option key={index} value={index}>{label}</option>)}</select></label>}
      <label><span className="small fw-semibold">{t("backup.hour")}</span><select className="form-select mt-1" value={policy.hour} disabled={saving} onChange={event => void save({ hour: Number(event.target.value) })} style={tabular}>
        {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{`${String(hour).padStart(2, "0")}:00`}</option>)}</select></label>
      <button type="button" className="btn btn-outline-secondary" disabled={saving || !data.destination} onClick={() => void runNow()}>{t("backup.runNow")}</button>
    </div>
    {message && <p className="small mb-0" role="status">{message}</p>}
    <div className="dashboard-card p-3">
      <h3 className="h6 fw-bold">{t("backup.history")}</h3>
      {data.runs.length ? <div className="table-responsive"><table className="table table-sm align-middle mb-0" style={tabular}>
        <thead><tr><th>{t("backup.date")}</th><th>{t("backup.status")}</th><th>{t("backup.size")}</th><th>{t("backup.destination")}</th><th>{t("backup.reason")}</th></tr></thead>
        <tbody>{data.runs.map(run => <tr key={run.id}><td>{when(run.created_at)}</td><td><span className={`badge text-bg-${TONE[run.status]}`}>{t(`backup.status.${run.status}`)}</span></td><td>{size(run.size)}</td><td>{run.destination || "—"}</td>
          <td>{run.error_code ? `${t(`backup.stage.${run.error_stage || "generate"}` as TranslationKey)}: ${t(`backup.error.${ERRORS.has(run.error_code) ? run.error_code : "other"}` as TranslationKey)}` : "—"}</td></tr>)}</tbody>
      </table></div> : <p className="small text-muted mb-0">{t("backup.empty")}</p>}
    </div>
  </div>;
}
