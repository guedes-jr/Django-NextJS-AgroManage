"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Lightbulb, Star } from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { IMPROVEMENT_TONE, wikiEngagementApi, type ImprovementRequest, type WikiFavorite } from "./wikiEngagement";

/** Profile → documentation favorites and the user's improvement protocols. */
export function ProfileDocumentation() {
  const { t, language } = useOrganizationLocale();
  const [favorites, setFavorites] = useState<WikiFavorite[] | null>(null);
  const [requests, setRequests] = useState<ImprovementRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let active = true;
    Promise.all([wikiEngagementApi.favorites(), wikiEngagementApi.improvements()])
      .then(([favoriteRows, requestRows]) => { if (active) { setFavorites(favoriteRows); setRequests(requestRows); } })
      .catch(() => { if (active) setFailed(true); });
    if (new URLSearchParams(window.location.search).get("tab") === "documentacao") window.setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth" }), 300);
    return () => { active = false; };
  }, []);
  const day = (value: string) => new Date(value).toLocaleDateString(language);
  return <section ref={ref} id="documentacao" className="row g-4 mt-1">
    <div className="col-12 col-lg-6"><div className="dashboard-card p-4 h-100">
      <h2 className="h6 fw-bold d-flex align-items-center gap-2"><Star size={16}/>{t("profileDocs.favorites")}</h2>
      {failed ? <p className="small text-danger mb-0" role="alert">{t("profileDocs.failed")}</p> : !favorites ? <p className="small mb-0" role="status">{t("qr.loading")}</p> : favorites.length ?
        <ul className="list-unstyled mb-0">{favorites.map(row => <li key={row.slug} className="py-2 border-bottom">
          <Link href={`/ajuda/artigos/${row.slug}`} className="fw-semibold text-decoration-none d-inline-flex align-items-center gap-1">{row.title}<ExternalLink size={12}/></Link>
          <div className="small text-muted">{row.book_name} · {day(row.saved_at)}</div>
        </li>)}</ul> : <p className="small text-muted mb-0">{t("profileDocs.noFavorites")} <Link href="/ajuda">{t("profileDocs.openDocs")}</Link></p>}
    </div></div>
    <div className="col-12 col-lg-6"><div className="dashboard-card p-4 h-100">
      <div className="d-flex justify-content-between align-items-center gap-2 mb-2"><h2 className="h6 fw-bold d-flex align-items-center gap-2 mb-0"><Lightbulb size={16}/>{t("profileDocs.requests")}</h2>
        <Link href="/ajuda/sugestao" className="btn btn-sm btn-outline-secondary">{t("profileDocs.newRequest")}</Link></div>
      {failed ? <p className="small text-danger mb-0" role="alert">{t("profileDocs.failed")}</p> : !requests ? <p className="small mb-0" role="status">{t("qr.loading")}</p> : requests.length ?
        <ul className="list-unstyled mb-0">{requests.map(row => <li key={row.id} className="py-2 border-bottom">
          <div className="d-flex justify-content-between gap-2 flex-wrap"><span className="small text-muted" style={{ fontVariantNumeric: "tabular-nums" }}>{row.protocol} · {day(row.created_at)}</span>
            <span className={`badge text-bg-${IMPROVEMENT_TONE[row.status]}`}>{t(`profileDocs.status.${row.status}` as TranslationKey)}</span></div>
          <div className="fw-semibold">{row.title}</div>
          {row.status_note && <div className="small text-muted">{row.status_note}</div>}
        </li>)}</ul> : <p className="small text-muted mb-0">{t("profileDocs.noRequests")}</p>}
    </div></div>
  </section>;
}
