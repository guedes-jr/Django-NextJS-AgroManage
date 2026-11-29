"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useOrganizationLocale } from "@/lib/locale";
import { errorDetail, errorStatus, qrApi, type InspectionResult, type QrTarget } from "./qrApi";

const localDate = () => { const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); return now.toISOString().slice(0, 10); };
const RESULTS: InspectionResult[] = ["ok", "attention", "failure"];

/** Read QR: confirms item and farm before any entry; revoked, inactive, foreign and no-access labels explain why. */
export function QrResolvePage() {
  const { token } = useParams<{ token: string }>();
  const { t } = useOrganizationLocale();
  const [target, setTarget] = useState<QrTarget | null>(null);
  const [failure, setFailure] = useState<"revoked" | "inactive" | "forbidden" | "unknown" | "error" | null>(null);
  const [result, setResult] = useState<InspectionResult>("ok");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(localDate);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    qrApi.resolve(token).then(data => { if (active) setTarget(data); }).catch(error => {
      if (!active) return;
      const status = errorStatus(error);
      setFailure(status === 410 ? "revoked" : status === 409 ? "inactive" : status === 403 ? "forbidden" : status === 404 ? "unknown" : "error");
    });
    return () => { active = false; };
  }, [token]);

  const submit = async () => {
    if (!target || target.kind === "tank") return;
    setSaving(true); setFormError(null);
    try {
      await qrApi.inspect({ kind: target.kind, object_id: target.object_id, result, notes, date, qr_label: target.id, request_key: requestKey });
      setSaved(true);
    } catch (error) {
      setFormError(errorDetail(error) ?? t("qr.saveFailed"));
    } finally { setSaving(false); }
  };
  const again = () => { setSaved(false); setNotes(""); setResult("ok"); setRequestKey(crypto.randomUUID()); };

  return <div className="app-workspace" style={{ maxWidth: 640 }}>
    <h1 className="h3 fw-bold mb-3">{t("qr.readTitle")}</h1>
    {!target && !failure && <p role="status">{t("qr.loading")}</p>}
    {failure && <div className={`alert ${failure === "error" ? "alert-danger" : "alert-warning"}`} role="alert">
      <p className="mb-2">{t(`qr.failure.${failure}`)}</p>
      <Link href="/home" className="btn btn-sm btn-outline-secondary">{t("qr.backHome")}</Link>
    </div>}
    {target && <div className="dashboard-card p-3">
      <p className="small text-muted mb-1">{t(`qr.kind.${target.kind}`)} · {target.farm.name}</p>
      <p className="fw-bold mb-3" style={{ fontSize: 17 }}>{target.name}</p>
      {target.kind === "tank" ? <>
        <p className="small mb-3">{t("qr.tankHint")}</p>
        <Link href="/home/seguimento/pecuaria-leiteira/tanque-de-leite" className="btn btn-primary">{t("qr.openTank")}</Link>
      </> : saved ? <div role="status">
        <div className="alert alert-success py-2">{t("qr.saved")}</div>
        <button type="button" className="btn btn-outline-secondary" onClick={again}>{t("qr.newInspection")}</button>
      </div> : <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <fieldset className="mb-3"><legend className="small fw-semibold">{t("qr.result")}</legend>
          <div className="d-flex flex-wrap gap-2">{RESULTS.map(value => <label key={value} className={`btn btn-sm ${result === value ? "btn-primary" : "btn-outline-secondary"}`}>
            <input type="radio" className="visually-hidden" name="result" value={value} checked={result === value} onChange={() => setResult(value)}/>{t(`qr.result.${value}`)}
          </label>)}</div>
        </fieldset>
        <label className="d-block mb-3"><span className="small fw-semibold">{t("qr.date")}</span><input type="date" className="form-control mt-1" value={date} max={localDate()} onChange={event => setDate(event.target.value)} required/></label>
        <label className="d-block mb-3"><span className="small fw-semibold">{t("qr.notes")}{result !== "ok" ? " *" : ""}</span><textarea className="form-control mt-1" rows={3} value={notes} onChange={event => setNotes(event.target.value)} required={result !== "ok"} minLength={result !== "ok" ? 5 : undefined}/></label>
        {formError && <div className="alert alert-danger py-2" role="alert">{formError}</div>}
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t("qr.saving") : t("qr.saveInspection")}</button>
      </form>}
    </div>}
  </div>;
}
