"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";

type Step = { code: "farm" | "dairy_animals" | "first_milk"; done: boolean; allowed: boolean; farm?: { id: string; name: string } | null };
type Checklist = { visible: boolean; state: "active" | "postponed" | "dismissed" | ""; completed?: boolean; segments: { code: string; steps: Step[]; completed: boolean }[] };

const routes: Record<Step["code"], string> = {
  farm: "/home/estrutura/propriedade",
  dairy_animals: "/home/seguimento/pecuaria-leiteira/cadastro",
  first_milk: "/home/seguimento/pecuaria-leiteira/leite",
};

/** First-operation checklist (dairy first). Progress comes from the server, so it matches every device. */
export function GettingStarted() {
  const { t } = useOrganizationLocale();
  const [data, setData] = useState<Checklist | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    apiClient.get<Checklist>("/organizations/me/getting-started/").then(({ data }) => { if (active) setData(data); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const act = async (action: "postpone" | "resume") => {
    setBusy(true);
    try { setData((await apiClient.post<Checklist>("/organizations/me/getting-started/", { action })).data); } catch { /* keeps the current state */ } finally { setBusy(false); }
  };
  if (!data?.visible) return null;
  if (data.state === "postponed") return <div className="dashboard-card p-3 mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
    <span className="small">{t("gettingStarted.postponed")}</span>
    <button className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void act("resume")}>{t("gettingStarted.resume")}</button>
  </div>;
  return <section className="dashboard-card p-3 mb-3" aria-label={t("gettingStarted.title")}>
    <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
      <div><h2 className="h6 fw-bold mb-1">{t("gettingStarted.title")}</h2><p className="small text-muted mb-0">{t("gettingStarted.description")}</p></div>
      <button className="btn btn-sm btn-outline-secondary align-self-start" disabled={busy} onClick={() => void act("postpone")}>{t("gettingStarted.postpone")}</button>
    </div>
    {data.segments.map(segment => <ol key={segment.code} className="list-unstyled mb-0">
      {segment.steps.map(step => {
        const farm = segment.steps.find(item => item.code === "farm")?.farm;
        const href = step.code !== "farm" && farm ? `${routes[step.code]}?farm=${farm.id}` : routes[step.code];
        return <li key={step.code} className="d-flex flex-wrap align-items-center gap-2 py-2 border-top">
          {step.done ? <CheckCircle2 size={18} className="text-success" aria-hidden /> : <Circle size={18} className="text-muted" aria-hidden />}
          <span className={`flex-grow-1 small ${step.done ? "text-muted" : "fw-semibold"}`}>{t(`gettingStarted.step.${step.code}`)}{step.done ? ` · ${t("gettingStarted.done")}` : ""}</span>
          {!step.done && step.allowed && <Link className="btn btn-sm btn-success" href={href}>{t("gettingStarted.go")}</Link>}
          {!step.done && !step.allowed && <span className="small text-muted">{t("gettingStarted.notAllowed")}</span>}
        </li>;
      })}
    </ol>)}
  </section>;
}
