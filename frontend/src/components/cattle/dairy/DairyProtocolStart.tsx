"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { scrollToReproductionStep } from "@/components/reproducao/scrollToReproductionStep";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { cattleOperations } from "@/services/cattleOperationsService";
import { CattleReproductionForm } from "../CattleReproductionForm";
import { localToday } from "./dairyLabels";
import styles from "./dairy-reproduction.module.css";

type Protocol = { id: string; name: string; version: number };
type Member = { id: string; full_name: string };
type CycleStatus = "cycling" | "not_cycling";
type Catalog = { protocols: Protocol[]; members: Member[] } | { error: string };

export function DairyProtocolStart({ animal, inline = false, catalogHref, onClose, onSaved, onBusyChange }: {
  animal: { id: string; identifier: string };
  inline?: boolean;
  catalogHref?: string;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const [cycle, setCycle] = useState<CycleStatus | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [retry, setRetry] = useState(0);
  const [requestKey] = useState(() => crypto.randomUUID());
  const step = useRef<HTMLElement>(null);
  const chosen = cycle !== null;

  useEffect(() => {
    if (inline) scrollToReproductionStep(step.current);
  }, [inline]);

  useEffect(() => {
    if (!chosen) return;
    const controller = new AbortController();
    async function loadCatalog() {
      try {
        const page = await cattleOperations.page<Protocol>("protocols", { page_size: 100 }, controller.signal);
        const members = page.results.length ? await cattleOperations.read<Member[]>("members", {}, controller.signal) : [];
        if (!controller.signal.aborted) setCatalog({ protocols: page.results, members });
      } catch (reason) {
        if (!controller.signal.aborted) setCatalog({ error: cattleError(reason, language) });
      }
    }
    void loadCatalog();
    return () => controller.abort();
  }, [chosen, language, retry]);

  const title = t("dairyRepro.form.protocolTitle", { animal: animal.identifier });
  const choices = { cycling: t("dairyRepro.form.cycling"), not_cycling: t("dairyRepro.form.notCycling") };
  const chooseCycle = <div role="group" aria-label={t("dairyRepro.form.cycleQuestion")}>
    <p className={styles.muted}>{t("dairyRepro.form.cycleQuestion")}</p>
    <div className="d-flex flex-wrap gap-2 mt-2">{(Object.keys(choices) as CycleStatus[]).map(value =>
      <button key={value} type="button" aria-pressed={cycle === value}
        className={`btn btn-sm rounded-pill ${cycle === value ? "btn-success" : "btn-outline-secondary"}`}
        onClick={() => setCycle(value)}>{choices[value]}</button>)}</div>
  </div>;
  const catalogState = !chosen ? null : !catalog
    ? <p role="status" className={`${styles.muted} mt-3`}>{t("dairyRepro.loading")}</p>
    : "error" in catalog ? <p role="alert" className="mt-3 mb-0">{catalog.error}{" "}
      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setCatalog(null); setRetry(value => value + 1); }}>{t("lotReport.retry")}</button></p>
    : !catalog.protocols.length ? <div className="mt-3">
      <p role="status" className={styles.muted}>{t("dairyRepro.form.protocolCatalogEmpty")}</p>
      {catalogHref && <Link className="btn btn-sm btn-outline-success mt-2" href={catalogHref}>{t("dairyRepro.protocols")}</Link>}
    </div> : null;

  const form = cycle && catalog && "protocols" in catalog && catalog.protocols.length > 0 ? <CattleReproductionForm key={cycle} inline={inline}
    spec={{ title: t("dairyRepro.form.protocolDetails"), description: `${choices[cycle]} · ${t("workspace.scheduledStagesWillBeAddedToTheAgendaExecutionDoes")}`,
      initial: { start_date: localToday() },
      fields: [
        { name: "protocol", label: t("workspace.protocolVersion"), type: "select", choices: true, required: true,
          options: catalog.protocols.map(row => ({ value: row.id, label: `${row.name} · v${row.version}` })) },
        { name: "start_date", label: t("workspace.start"), type: "date", required: true },
        { name: "assigned_to", label: t("reproduction.responsible"), type: "select", required: true,
          options: catalog.members.map(row => ({ value: row.id, label: row.full_name })) },
      ],
      save: values => cattleOperations.command("start-protocol", { ...values, animal: animal.id, cycle_status: cycle, request_key: requestKey }),
    }} onClose={onClose} onSaved={onSaved} onBusyChange={onBusyChange}/> : null;

  if (form) return form;
  if (!inline) {
    return <Modal isOpen variant="reproduction" title={title} onClose={onClose}>
      {chooseCycle}
      {catalogState}
    </Modal>;
  }

  return <section ref={step} className={`${styles.panel} ${styles.launchStep} ${styles.protocolChoice}`} aria-label={title}>
    <div className="d-flex gap-2 justify-content-between align-items-center">
      <h2 className={styles.stepTitle}><b>3</b>{title}</h2>
      <button type="button" className={styles.iconButton} aria-label={t("reproduction.cancel")} onClick={onClose}><X size={16} aria-hidden="true"/></button>
    </div>
    {chooseCycle}
    {catalogState}
  </section>;
}
