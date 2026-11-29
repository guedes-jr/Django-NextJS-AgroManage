"use client";

import { useEffect, useState } from "react";
import { Smartphone, Monitor, Trash2 } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import notificationService, { type PushDevices } from "@/services/notificationService";

/** Devices and browsers of the account that receive push, with removal (shared with Mobile). */
export default function PushDevicesList() {
  const { t } = useOrganizationLocale();
  const [data, setData] = useState<PushDevices | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    notificationService.pushDevices(controller.signal).then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const remove = async (id: string) => {
    setBusy(id);
    try {
      await notificationService.removePushDevice(id);
      setData(current => current && { devices: current.devices.filter(item => item.id !== id), browsers: current.browsers.filter(item => item.id !== id) });
    } catch { setFailed(true); } finally { setBusy(""); }
  };
  const date = (value: string) => new Date(value).toLocaleDateString();
  const rows = data ? [
    ...data.devices.map(item => ({ id: item.id, icon: <Smartphone size={16} />, label: `${item.platform === "ios" ? "iPhone" : "Android"}${item.app_version ? ` · ${item.app_version}` : ""}`, seen: item.last_seen_at })),
    ...data.browsers.map(item => ({ id: item.id, icon: <Monitor size={16} />, label: item.user_agent || t("notificationPreferences.pushBrowser"), seen: item.last_seen_at })),
  ] : [];
  return (
    <section className="dashboard-card p-4 border-dashed mb-4" aria-label={t("notificationPreferences.pushDevicesTitle")}>
      <h4 className="fw-bold small mb-1">{t("notificationPreferences.pushDevicesTitle")}</h4>
      {failed && <p className="small text-danger mb-2" role="alert">{t("notificationTelegram.failed")}</p>}
      {data && !rows.length && <p className="small text-muted mb-0">{t("notificationPreferences.pushDevicesEmpty")}</p>}
      {!!rows.length && <ul className="list-unstyled mb-0">{rows.map(row => (
        <li key={row.id} className="d-flex align-items-center justify-content-between gap-2 py-2 border-top">
          <span className="d-flex align-items-center gap-2 small text-break">{row.icon}{row.label}<span className="text-muted">· {date(row.seen)}</span></span>
          <button type="button" className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1" disabled={busy === row.id} onClick={() => void remove(row.id)}><Trash2 size={14} />{t("notificationPreferences.pushDevicesRemove")}</button>
        </li>))}</ul>}
    </section>
  );
}
