"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { scrollToReproductionStep } from "@/components/reproducao/scrollToReproductionStep";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { cattleOperations } from "@/services/cattleOperationsService";
import { day, localToday } from "./dairyLabels";
import styles from "./dairy-reproduction.module.css";

const durations = [10, 11] as const;
type Duration = typeof durations[number];
type CycleStatus = "cycling" | "not_cycling";
type Member = { id: string; full_name: string };
type Standard = { management_days: Duration; steps: { day: number; name: string }[] };
type Catalog = { standards: Standard[]; members: Member[] } | { error: string };

export function DairyProtocolStart({ animal, inline = false, onClose, onSaved, onBusyChange }: {
  animal: { id: string; identifier: string };
  inline?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const [cycle, setCycle] = useState<CycleStatus | null>(null);
  const [duration, setDuration] = useState<Duration | null>(null);
  const [startDate, setStartDate] = useState(localToday);
  const [assignee, setAssignee] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestKey] = useState(() => crypto.randomUUID());
  const section = useRef<HTMLElement>(null);
  const durationStep = useRef<HTMLDivElement>(null);
  const formStep = useRef<HTMLDivElement>(null);
  const choseCycle = cycle !== null;
  const choseDuration = duration !== null;

  useEffect(() => { if (inline) scrollToReproductionStep(section.current); }, [inline]);
  useEffect(() => { if (inline && choseCycle) scrollToReproductionStep(durationStep.current, "nearest"); }, [inline, choseCycle]);
  useEffect(() => { if (inline && choseDuration) scrollToReproductionStep(formStep.current, "nearest"); }, [inline, choseDuration]);

  useEffect(() => {
    if (!choseDuration) return;
    const controller = new AbortController();
    Promise.all([
      cattleOperations.read<Standard[]>("dairy-standard-protocols", {}, controller.signal),
      cattleOperations.read<Member[]>("members", {}, controller.signal),
    ]).then(([standards, members]) => {
      if (!controller.signal.aborted) setCatalog({ standards, members });
    }).catch(reason => {
      if (!controller.signal.aborted) setCatalog({ error: cattleError(reason, language) });
    });
    return () => controller.abort();
  }, [choseDuration, language, retry]);

  const title = t("dairyRepro.form.protocolTitle", { animal: animal.identifier });
  const cycles = { cycling: t("dairyRepro.form.cycling"), not_cycling: t("dairyRepro.form.notCycling") };
  const options = catalog && "standards" in catalog ? catalog : null;
  const standard = options?.standards.find(item => item.management_days === duration);
  const ready = cycle && duration && standard && startDate && assignee;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    onBusyChange?.(true);
    try {
      await cattleOperations.command("start-protocol", {
        animal: animal.id, cycle_status: cycle, management_days: duration,
        start_date: startDate, assigned_to: assignee, request_key: requestKey,
      });
      onSaved();
    } catch (reason) {
      setError(cattleError(reason, language));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const form = <form onSubmit={save} className={styles.launch}>
    <fieldset>
      <legend className={styles.muted}>{t("dairyRepro.form.cycleQuestion")}</legend>
      <div className="d-flex flex-wrap gap-2 mt-1">{(Object.keys(cycles) as CycleStatus[]).map(value =>
        <button key={value} type="button" disabled={busy} aria-pressed={cycle === value}
          className={`btn btn-sm rounded-pill ${cycle === value ? "btn-success" : "btn-outline-secondary"}`}
          onClick={() => { setCycle(value); setError(""); }}>{cycles[value]}</button>)}</div>
    </fieldset>
    {cycle && <div ref={durationStep} className={styles.launchStep}><fieldset>
      <legend className={styles.muted}>{t("dairyRepro.form.managementDays")}</legend>
      <div className="d-flex flex-wrap gap-2 mt-1">{durations.map(value =>
        <button key={value} type="button" disabled={busy} aria-pressed={duration === value}
          className={`btn btn-sm rounded-pill ${duration === value ? "btn-success" : "btn-outline-secondary"}`}
          onClick={() => { setDuration(value); setError(""); }}>{t("dairyRepro.unit.days", { value })}</button>)}</div>
    </fieldset></div>}
    {duration && <div ref={formStep} className={`${styles.launch} ${styles.launchStep}`}>
      {!catalog ? <p role="status" className={styles.muted}>{t("dairyRepro.loading")}</p>
        : !standard || !options ? <p role="alert" className="mb-0">
          {"error" in catalog ? catalog.error : t("reproduction.submitFailed")}{" "}
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setCatalog(null); setRetry(value => value + 1); }}>{t("lotReport.retry")}</button>
        </p> : <>
          <div className={styles.filters}>
            <label>{t("workspace.start")} (D0)<input type="date" className="form-control form-control-sm" required disabled={busy}
              value={startDate} onChange={event => setStartDate(event.target.value)}/></label>
            <label>{t("reproduction.responsible")}<select className="form-select form-select-sm" required disabled={busy}
              value={assignee} onChange={event => setAssignee(event.target.value)}>
              <option value="">{t("reproduction.select")}</option>
              {options.members.map(member => <option key={member.id} value={member.id}>{member.full_name}</option>)}
            </select></label>
          </div>
          <section className={styles.protocolSchedule} aria-label={t("dairyRepro.form.plannedStages")}>
            <strong>{t("dairyRepro.form.plannedStages")}</strong>
            <ul className={styles.list}>{standard.steps.map(stage => {
              const date = startDate ? new Date(`${startDate}T12:00:00Z`) : null;
              if (date) date.setUTCDate(date.getUTCDate() + stage.day);
              const scheduled = date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
              return <li key={stage.day}><span><b>D{stage.day}{scheduled && ` · ${day(scheduled, language)}`}</b> · {stage.name}</span></li>;
            })}</ul>
          </section>
          {error && <p role="alert" className="text-danger mb-0">{error}</p>}
          <div className="d-flex justify-content-end"><button type="submit" className="btn btn-success" disabled={!ready || busy}>
            {t(busy ? "reproduction.saving" : "workspace.startProtocol")}</button></div>
        </>}
    </div>}
  </form>;

  if (!inline) return <Modal isOpen variant="reproduction" title={title} onClose={() => { if (!busy) onClose(); }}>{form}</Modal>;
  return <section ref={section} className={`${styles.panel} ${styles.launchStep} ${styles.protocolChoice}`} aria-label={title}>
    <div className="d-flex gap-2 justify-content-between align-items-center">
      <h2 className={styles.stepTitle}><b>3</b>{title}</h2>
      <button type="button" className={styles.iconButton} aria-label={t("reproduction.cancel")} onClick={onClose} disabled={busy}><X size={16} aria-hidden="true"/></button>
    </div>
    {form}
  </section>;
}
