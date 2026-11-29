"use client";

import { useCallback, useEffect, useState } from "react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { errorDetail, qrApi, type QrKind, type QrLabel } from "./qrApi";

type Option = { id: string; name: string };
type Page<T> = { results?: T[] } | T[];
const rows = <T,>(data: Page<T>) => (Array.isArray(data) ? data : data.results ?? []);

async function options(kind: QrKind): Promise<Option[]> {
  if (kind === "tank") {
    const { data } = await apiClient.get<Page<{ id: string; name: string; farm_name?: string; is_active: boolean }>>("/livestock/cattle/milk-tanks/", { params: { page_size: 200 } });
    return rows(data).filter(row => row.is_active).map(row => ({ id: row.id, name: row.farm_name ? `${row.name} · ${row.farm_name}` : row.name }));
  }
  if (kind === "asset") {
    const { data } = await apiClient.get<Page<{ id: string; brand: string; model: string; asset_type_display?: string; is_active: boolean }>>("/farms/assets/", { params: { page_size: 200 } });
    return rows(data).filter(row => row.is_active).map(row => ({ id: row.id, name: [row.asset_type_display, row.brand, row.model].filter(Boolean).join(" ") }));
  }
  const { data } = await apiClient.get<Page<{ id: string; name: string | null; batch_code: string }>>("/livestock/batches/", { params: { status: "active", page_size: 200 } });
  return rows(data).map(row => ({ id: row.id, name: row.name || row.batch_code }));
}

function LabelCode({ label }: { label: QrLabel }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    qrApi.svg(label.id).then(svg => { url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); setSrc(url); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [label.id]);
  // eslint-disable-next-line @next/next/no-img-element -- local blob of the authenticated SVG
  return src ? <img src={src} alt="" width={132} height={132}/> : <div style={{ width: 132, height: 132 }} className="bg-light"/>;
}

/** Labels management (managers and administrators): one active label per item; reprint, replace and revoke. */
export function QrLabelsPage() {
  const { t } = useOrganizationLocale();
  const access = useOrganizationAccess();
  const allowed = access?.role === "admin" || access?.role === "manager";
  const [labels, setLabels] = useState<QrLabel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<QrKind>("tank");
  const [items, setItems] = useState<Option[]>([]);
  const [item, setItem] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => qrApi.labels({}).then(data => { setLabels(data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    options(kind).then(data => { if (active) { setItems(data); setItem(""); } }).catch(() => { if (active) setItems([]); });
    return () => { active = false; };
  }, [allowed, kind]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await action(); await load(); } catch (failure) { setError(errorDetail(failure) ?? t("qr.saveFailed")); } finally { setBusy(false); }
  };
  if (!allowed) return <div className="dashboard-card p-4">{t("qr.noAccess")}</div>;
  return <div className="app-workspace">
    <header className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3 d-print-none">
      <div><h1 className="h3 fw-bold mb-1">{t("qr.labelsTitle")}</h1><p className="text-muted mb-0">{t("qr.labelsHint")}</p></div>
      <button type="button" className="btn btn-outline-secondary" onClick={() => window.print()} disabled={!labels?.length}>{t("qr.print")}</button>
    </header>
    <form className="dashboard-card p-3 mb-3 d-flex flex-wrap gap-2 align-items-end d-print-none" onSubmit={event => { event.preventDefault(); if (item) void run(() => qrApi.issue(kind, item)); }}>
      <label><span className="small fw-semibold">{t("qr.kindLabel")}</span><select className="form-select mt-1" value={kind} onChange={event => setKind(event.target.value as QrKind)}>
        {(["tank", "asset", "batch"] as QrKind[]).map(value => <option key={value} value={value}>{t(`qr.kind.${value}`)}</option>)}
      </select></label>
      <label className="flex-grow-1"><span className="small fw-semibold">{t("qr.item")}</span><select className="form-select mt-1" value={item} onChange={event => setItem(event.target.value)} required>
        <option value="">{t("qr.chooseItem")}</option>{items.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <button type="submit" className="btn btn-primary" disabled={busy || !item}>{t("qr.issue")}</button>
    </form>
    {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
    {failed && <div className="alert alert-danger py-2" role="alert">{t("qr.loadFailed")} <button type="button" className="btn btn-link btn-sm p-0" onClick={() => void load()}>{t("qr.retry")}</button></div>}
    {!labels && !failed && <p role="status">{t("qr.loading")}</p>}
    {labels && !labels.length && <p className="text-muted">{t("qr.empty")}</p>}
    {labels && labels.length > 0 && <div className="row g-3">{labels.map(label => <div key={label.id} className="col-sm-6 col-lg-4 col-xl-3">
      <div className="dashboard-card p-3 h-100 text-center" style={{ breakInside: "avoid" }}>
        <LabelCode label={label}/>
        <p className="small text-muted mb-0 mt-2">{t(`qr.kind.${label.kind}`)} · {label.farm.name}</p>
        <p className="fw-bold mb-2">{label.label}</p>
        <div className="d-flex justify-content-center gap-2 d-print-none">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => { if (window.confirm(t("qr.replaceConfirm"))) void run(() => qrApi.replace(label.id)); }}>{t("qr.replace")}</button>
          <button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => { const reason = window.prompt(t("qr.revokeReason")); if (reason !== null) void run(() => qrApi.revoke(label.id, reason)); }}>{t("qr.revoke")}</button>
        </div>
      </div>
    </div>)}</div>}
  </div>;
}
