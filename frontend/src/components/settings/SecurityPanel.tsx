"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CalendarDays, CircleCheck, Fingerprint, Headphones, History, KeyRound, Lightbulb, LockKeyhole, Monitor, ShieldCheck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { accountSecurityMessages } from "@/lib/accountSecurityMessages";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { apiMessage } from "@/services/onboarding";

type Session = { id: string; device: string; browser: string; last_seen_at: string; current: boolean };
type SecurityEvent = { id: number; kind: string; device: string; browser: string; created_at: string };
type Overview = { mfa_enabled: boolean; has_password: boolean; can_revoke_others: boolean; sessions: Session[]; events: SecurityEvent[] };

export function SecurityPanel({ onChangePassword }: { onChangePassword: () => void }) {
  const { language, t } = useOrganizationLocale();
  const copy = accountSecurityMessages[language];
  const [data, setData] = useState<Overview>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [dialog, setDialog] = useState<"authenticator" | "sessions">();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const date = (value: string) => new Date(value).toLocaleString(language, { dateStyle: "short", timeStyle: "short" });

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<Overview>("/auth/security/", { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) { setData(response.data); setFailed(false); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const close = () => {
    setDialog(undefined); setSecret(""); setCode(""); setPassword(""); setRecoveryCodes([]); setError("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !data) return;
    setBusy(true); setError(""); setFeedback("");
    try {
      if (dialog === "sessions") {
        await apiClient.post("/auth/security/sessions/revoke-others/");
        close();
      } else if (data.mfa_enabled) {
        await apiClient.post("/auth/security/authenticator/disable/", { password, code });
        close();
      } else if (secret) {
        const { data: result } = await apiClient.post<{ recovery_codes: string[] }>("/auth/security/authenticator/enable/", { code });
        setRecoveryCodes(result.recovery_codes); setSecret(""); setCode(""); setPassword("");
      } else {
        const { data: result } = await apiClient.post<{ secret: string }>("/auth/security/authenticator/start/", { password });
        setSecret(result.secret); setPassword("");
        return;
      }
      setFeedback(copy.saved);
      setAttempt(value => value + 1);
    } catch (cause) {
      setError(apiMessage(cause) || copy.error);
    } finally {
      setBusy(false);
    }
  };

  if (failed && !data) return <div role="alert">{copy.error} <button className="btn btn-outline-secondary" type="button" onClick={() => setAttempt(value => value + 1)}>{copy.retry}</button></div>;
  if (!data) return <p role="status">{t("qr.loading")}</p>;

  const activity = data.sessions[0];
  const descriptions: Record<string, string> = {
    login: copy.login, password_changed: copy.passwordChanged, mfa_enabled: copy.mfaEnabled,
    mfa_disabled: copy.mfaDisabled, sessions_revoked: copy.sessionsRevoked,
  };
  return <div className="backup-dashboard">
    <section className="subscription-overview security-overview" aria-label={copy.title}>
      <div className="subscription-overview-item"><ShieldCheck size={27} aria-hidden="true"/><div><strong>{data.mfa_enabled ? copy.statusOn : copy.statusOff}</strong></div></div>
      <div className="subscription-overview-item"><CalendarDays size={24} aria-hidden="true"/><div>
        <span>{copy.lastActivity}</span><strong>{activity ? date(activity.last_seen_at) : copy.noActivity}</strong>
        {activity && <span>{[activity.device, activity.browser].filter(Boolean).join(" · ")}</span>}
      </div></div>
    </section>
    {feedback && <p className="settings-note mb-0" role="status">{feedback}</p>}
    <div className="backup-dashboard-grid">
      <div className="backup-dashboard-aside">
        <section className="subscription-dashboard-card">
          <header className="subscription-dashboard-heading"><LockKeyhole size={21} aria-hidden="true"/><h2>{copy.authentication}</h2></header>
          <div className="security-auth-grid">
            <div className="security-auth-tile"><Fingerprint size={24} aria-hidden="true"/><div>
              <h3>{t("settings.security.twoFactor")}</h3><p>{t("settings.security.twoFactorDescription")}</p>
              <button className="btn btn-outline-secondary btn-sm" type="button" disabled={!data.can_revoke_others} onClick={() => setDialog("authenticator")}>{copy.manage}</button>
            </div></div>
            <div className="security-auth-tile"><KeyRound size={24} aria-hidden="true"/><div>
              <h3>{t("settings.security.changePassword")}</h3><p>{data.has_password ? t("settings.security.passwordTip") : copy.noPassword}</p>
              {data.has_password && <button className="btn btn-outline-secondary btn-sm" type="button" onClick={onChangePassword}>{t("settings.security.change")}</button>}
            </div></div>
          </div>
          {!data.can_revoke_others && <p className="settings-note mb-0">{copy.relogin}</p>}
        </section>
        <section className="subscription-dashboard-card">
          <header className="settings-section-header">
            <div className="subscription-dashboard-heading"><Monitor size={21} aria-hidden="true"/><h2 id="security-sessions">{copy.sessions}</h2></div>
            <button className="btn btn-outline-secondary btn-sm" type="button" disabled={!data.can_revoke_others} onClick={() => setDialog("sessions")}>{copy.revoke}</button>
          </header>
          {data.sessions.length ? <div className="table-responsive backup-history-table" role="region" tabIndex={0} aria-labelledby="security-sessions">
            <table className="table table-sm mb-0"><thead><tr><th scope="col">{copy.device}</th><th scope="col">{copy.browser}</th><th scope="col">{copy.lastAccess}</th></tr></thead>
              <tbody>{data.sessions.map(session => <tr key={session.id}><td>{session.device || "—"}</td><td>{session.browser || "—"}</td>
                <td>{date(session.last_seen_at)} {session.current && <span className="badge rounded-pill text-bg-success">{copy.current}</span>}</td></tr>)}</tbody>
            </table>
          </div> : <p className="settings-note mb-0">{copy.empty}</p>}
        </section>
        <section className="subscription-dashboard-card">
          <header className="settings-section-header">
            <div className="subscription-dashboard-heading"><History size={21} aria-hidden="true"/><h2 id="security-history">{copy.history}</h2></div>
            {data.events.length > 5 && !showAll && <button className="btn btn-outline-secondary btn-sm" type="button" onClick={() => setShowAll(true)}>{copy.all}</button>}
          </header>
          {data.events.length ? <div className="table-responsive backup-history-table" role="region" tabIndex={0} aria-labelledby="security-history">
            <table className="table table-sm mb-0"><thead><tr><th scope="col">{copy.lastAccess}</th><th scope="col">{copy.event}</th><th scope="col">{copy.info}</th></tr></thead>
              <tbody>{(showAll ? data.events : data.events.slice(0, 5)).map(item => <tr key={item.id}><td>{date(item.created_at)}</td>
                <td>{descriptions[item.kind] ?? "—"}</td><td>{[item.browser, item.device].filter(Boolean).join(" · ") || "—"}</td></tr>)}</tbody>
            </table>
          </div> : <p className="settings-note mb-0">{copy.empty}</p>}
        </section>
      </div>
      <aside className="backup-dashboard-aside">
        <section className="subscription-dashboard-card"><div className="subscription-dashboard-heading"><Lightbulb size={21} aria-hidden="true"/><h2>{copy.tips}</h2></div>
          <ul className="security-tip-list">{[copy.tipMfa, copy.tipPassword, copy.tipLinks].map(tip => <li key={tip}><CircleCheck size={16} aria-hidden="true"/>{tip}</li>)}</ul>
        </section>
        <section className="subscription-dashboard-card subscription-support-card"><div className="subscription-dashboard-heading"><Headphones size={21} aria-hidden="true"/><h2>{copy.help}</h2></div>
          <Link className="btn btn-light btn-sm align-self-start" href="/home/suporte">{t("subscription.billingHelp")}</Link>
        </section>
        <Link className="btn btn-outline-secondary" href="/privacidade">{copy.about}</Link>
      </aside>
    </div>
    {dialog && <Modal isOpen title={dialog === "sessions" ? copy.revoke : copy.manage} onClose={() => { if (!busy) close(); }}>
      {recoveryCodes.length ? <div className="p-3">
        <p>{copy.recovery}</p><ul>{recoveryCodes.map(item => <li key={item}><code>{item}</code></li>)}</ul>
        <button type="button" className="btn btn-primary" onClick={close}>{copy.done}</button>
      </div> : <form className="p-3 d-grid gap-3" onSubmit={submit}>
        {dialog === "sessions" ? <p className="mb-0">{copy.confirmRevoke}</p> : <>
          {data.has_password && !secret && <label>{copy.password}<input className="form-control" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}/></label>}
          {secret && <><p className="mb-0">{copy.setup}</p><code className="text-break">{secret}</code></>}
          {(secret || data.mfa_enabled) && <label>{copy.code}<input className="form-control" autoComplete="one-time-code" required maxLength={16}
            value={code} onChange={event => setCode(event.target.value)}/></label>}
        </>}
        {error && <p className="text-danger mb-0" role="alert">{error}</p>}
        <div className="d-flex gap-2 flex-wrap">
          <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={close}>{copy.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{dialog === "sessions" ? copy.revoke : data.mfa_enabled ? copy.disable : secret ? copy.enable : copy.begin}</button>
        </div>
      </form>}
    </Modal>}
  </div>;
}
