"use client";

import { useEffect, useState } from "react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { qrApi, type Inspection } from "./qrApi";

const TONE = { ok: "success", attention: "warning", failure: "danger" } as const;

/** Latest field inspections of an equipment or batch (managers and administrators; backend apps/farms/qr.py). */
export function InspectionHistory({ kind, objectId }: { kind: "asset" | "batch"; objectId: string }) {
  const { t, language } = useOrganizationLocale();
  const [rows, setRows] = useState<Inspection[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    qrApi.inspections(kind, objectId).then(data => { if (active) { setRows(data); setFailed(false); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [kind, objectId]);
  return <section aria-label={t("qr.history")} className="mt-3">
    <h3 className="h6 fw-bold">{t("qr.history")}</h3>
    {failed ? <p className="small text-danger mb-0" role="alert">{t("qr.loadFailed")}</p> : !rows ? <p className="small" role="status">{t("qr.loading")}</p> : !rows.length ? <p className="small text-muted mb-0">{t("qr.historyEmpty")}</p> :
      <ul className="list-unstyled mb-0">{rows.slice(0, 10).map(row => <li key={row.id} className="border-top py-2 small">
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{new Date(`${row.date}T12:00:00`).toLocaleDateString(language)}</span> · <span className={`badge text-bg-${TONE[row.result]}`}>{t(`qr.result.${row.result}` as TranslationKey)}</span>
        {row.created_by ? ` · ${row.created_by}` : ""}{row.notes ? <div className="text-muted">{row.notes}</div> : null}
      </li>)}</ul>}
  </section>;
}
