"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale } from "@/lib/locale";
import { DAIRY_OUTBOX_EVENT, DAIRY_OUTBOX_SYNCED, dairyEntries, removeDairy, sendDairyEntry } from "@/services/dairyOutbox";
import { dairyOutboxScope } from "@/services/dairyOutboxScope";
import { dairyLiters } from "@/services/dairyWorksheetService";
import { canAccessOrganizationPath } from "@/services/organizationAccess";
import { discardRegistration, registrationEntries, REGISTRATION_OUTBOX_CHANGED, REGISTRATION_OUTBOX_SYNCED, sendRegistration } from "@/services/registrationOutbox";

const online = () => navigator.onLine;
const serverOnline = () => true;
function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
export const useDairyOnline = () => useSyncExternalStore(subscribeOnline, online, serverOnline);

export function DairyOutboxStatus() {
  const access = useOrganizationAccess();
  const { t, organizationId } = useOrganizationLocale();
  const connected = useDairyOnline();
  const canSend = !!access && !access.read_only && ["admin", "manager", "operator"].includes(access.role)
    && canAccessOrganizationPath(access, "/home/seguimento/pecuaria-leiteira/leite");
  const [entries, setEntries] = useState<ReturnType<typeof dairyEntries>>([]);
  const [registrations, setRegistrations] = useState<ReturnType<typeof registrationEntries>>([]);
  const canRegister = !!access && !access.read_only && ["admin", "manager", "operator", "veterinarian"].includes(access.role);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    async function refresh(sync: boolean) {
      try {
        const storage = window.localStorage;
        const scope = dairyOutboxScope(storage, organizationId);
        const current = scope ? dairyEntries(storage, scope) : [];
        const pendingRegistrations = scope ? registrationEntries(storage, scope) : [];
        if (active) { setEntries(current); setRegistrations(pendingRegistrations); }
        if (!scope || !sync || !connected || !canRegister || busy.current) return;
        busy.current = true;
        try {
          let sent = false;
          for (const entry of canSend ? current : []) {
            if (!active || !navigator.onLine || dairyOutboxScope(storage, organizationId) !== scope) break;
            if (entry.rejected) continue;
            const result = await sendDairyEntry(storage, scope, entry.command);
            if (result.status === "sent") sent = true;
            if (result.status === "pending") break;
          }
          if (sent) window.dispatchEvent(new Event(DAIRY_OUTBOX_SYNCED));
          let registered = false;
          for (const entry of pendingRegistrations) {
            if (!active || !navigator.onLine || dairyOutboxScope(storage, organizationId) !== scope) break;
            if (entry.rejected) continue;
            const result = await sendRegistration(storage, scope, entry);
            if (result.status === "sent") registered = true;
            if (result.status === "queued") break;
          }
          if (registered) window.dispatchEvent(new Event(REGISTRATION_OUTBOX_SYNCED));
          if (active && dairyOutboxScope(storage, organizationId) === scope) {
            setEntries(dairyEntries(storage, scope));
            setRegistrations(registrationEntries(storage, scope));
          }
        } finally { busy.current = false; }
      } catch { /* The editor reports failures when it cannot persist an entry. */ }
    }
    const sync = () => { void refresh(true); };
    const update = () => { void refresh(false); };
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    window.addEventListener(DAIRY_OUTBOX_EVENT, update);
    window.addEventListener(REGISTRATION_OUTBOX_CHANGED, update);
    const interval = window.setInterval(sync, 15000);
    return () => {
      active = false;
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener(DAIRY_OUTBOX_EVENT, update);
      window.removeEventListener(REGISTRATION_OUTBOX_CHANGED, update);
      window.clearInterval(interval);
    };
  }, [connected, canSend, canRegister, organizationId]);

  if (!entries.length && !registrations.length) return null;
  return <aside className="alert alert-warning py-2" role="status">
    {!!entries.length && <div>{t("dairy.worksheet.queueCount", { count: entries.length })}</div>}
    {!!registrations.length && <div>{t("livestock.registration.queueCount", { count: registrations.length })}</div>}
    {registrations.some(entry => entry.rejected) && <details>
      <summary>{t("dairy.worksheet.queueRejected")}</summary>
      <ul className="mb-0">
        {registrations.filter(entry => entry.rejected).map(entry => {
          const rows = Array.isArray(entry.payload) ? entry.payload : [entry.payload];
          return <li key={entry.key}>
            {rows.map(row => String(row.identifier ?? row.batch_code ?? row.weighing_date ?? "")).join(", ")} · HTTP {entry.rejected}{" "}
            <button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => {
              const storage = window.localStorage;
              const scope = dairyOutboxScope(storage, organizationId);
              if (!scope || !window.confirm(t("dairy.worksheet.draftWarning"))) return;
              discardRegistration(storage, scope, entry);
              window.dispatchEvent(new Event(REGISTRATION_OUTBOX_CHANGED));
            }}>{t("dairy.worksheet.queueDiscard")}</button>
          </li>;
        })}
      </ul>
    </details>}
    {entries.some(entry => entry.rejected) && <details>
      <summary>{t("dairy.worksheet.queueRejected")}</summary>
      <ul className="mb-0">
        {entries.filter(entry => entry.rejected).map(({ command, rejected }) =>
          <li key={command.request_key}>
            {command.date} · {command.total?.liters ?? command.rows?.reduce((sum, row) => sum + dairyLiters(row), 0)} L · HTTP {rejected}{" "}
            <button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => {
              const storage = window.localStorage;
              const scope = dairyOutboxScope(storage, organizationId);
              if (!scope || !window.confirm(t("dairy.worksheet.draftWarning"))) return;
              removeDairy(storage, scope, command.request_key);
              window.dispatchEvent(new Event(DAIRY_OUTBOX_EVENT));
            }}>{t("dairy.worksheet.queueDiscard")}</button>
            {command.total?.notes && <p className="small mb-1">{command.total.notes}</p>}
            {command.rows?.map((row, index) => <p className="small mb-1" key={row.animal}>
              {index + 1}. {t("dairy.worksheet.morning")} {row.morning} L · {t("dairy.worksheet.afternoon")} {row.afternoon} L · {t("dairy.worksheet.evening")} {row.evening} L
              {Number(row.discarded_liters) > 0 && <> · {t("dairy.worksheet.discard")} {row.discarded_liters} L</>}
              {row.notes && <> · {row.notes}</>}
            </p>)}
          </li>
        )}
      </ul>
    </details>}
  </aside>;
}
