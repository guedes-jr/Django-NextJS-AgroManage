"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { scrollToReproductionStep } from "@/components/reproducao/scrollToReproductionStep";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { dairyReproduction, dairyVaccineDoseTypes, type DairyVaccineDoseType, type DairyVaccineOption } from "@/services/dairyReproductionService";
import { localToday } from "./dairyLabels";
import styles from "./dairy-reproduction.module.css";

const doseLabels: Record<DairyVaccineDoseType, TranslationKey> = {
  unica: "reproduction.singleDose", primeira: "clinical.firstDose", segunda: "clinical.secondDose",
  terceira: "clinical.thirdDose", reforco: "reproduction.boosterDose",
};
const EXTERNAL = "external";
const MAX_DOSES = 20;
const blank = (key: number) => ({ key, vaccine: "", name: "", dose: "", type: "unica" as DairyVaccineDoseType });
type Row = ReturnType<typeof blank>;

export function DairyVaccination({ animal, inline, onClose, onSaved, onBusyChange }: {
  animal: { id: string; farm: string; identifier: string };
  inline: boolean;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const [key] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(localToday);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState(() => [blank(0)]);
  const [vaccines, setVaccines] = useState<DairyVaccineOption[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [catalogError, setCatalogError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const nextRow = useRef(1);
  const submitting = useRef(false);
  const { id, farm, identifier } = animal;

  useEffect(() => { if (inline) scrollToReproductionStep(panel.current); }, [inline]);
  useEffect(() => {
    const controller = new AbortController();
    dairyReproduction.vaccines(id, farm, controller.signal).then(items => {
      if (!controller.signal.aborted) setVaccines(items);
    }).catch(reason => {
      if (!controller.signal.aborted) setCatalogError(cattleError(reason, language));
    });
    return () => controller.abort();
  }, [id, farm, language, attempt]);

  const update = (key: number, values: Partial<Row>) => {
    setRows(current => current.map(row => row.key === key ? { ...row, ...values } : row));
    setError("");
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const doses = rows.map(row => ({
      vaccine_item: row.vaccine === EXTERNAL ? null : row.vaccine,
      vaccine_name: row.vaccine === EXTERNAL ? row.name.trim() : "",
      dosage_ml: row.dose || null,
      dose_type: row.type,
    }));
    const identities = doses.map(row => row.vaccine_item || row.vaccine_name.toLowerCase());
    if (new Set(identities).size !== identities.length) {
      setError(t("dairyRepro.vaccination.duplicate"));
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    onBusyChange?.(true);
    try {
      await dairyReproduction.vaccinate(id, farm, { request_key: key, application_date: date, notes, doses });
      onSaved();
    } catch (reason) {
      setError(cattleError(reason, language));
    } finally {
      submitting.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const title = t("workspace.vaccinationValue", { value: identifier });
  const form = <form className={styles.launch} onSubmit={save}>
    <p className={styles.muted}>{t("dairyRepro.vaccination.hint")}</p>
    <div className={styles.filters}><label>{t("reproduction.applicationDateCapitalized")}
      <input className="form-control form-control-sm" type="date" value={date} max={localToday()} required disabled={busy}
        onChange={event => setDate(event.target.value)}/>
    </label></div>
    {catalogError && <p role="alert" className="small mb-0">{catalogError}{" "}
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy}
        onClick={() => { setCatalogError(""); setAttempt(value => value + 1); }}>{t("lotReport.retry")}</button>
    </p>}
    {rows.map((row, index) => <fieldset key={row.key} className={styles.vaccinationRow} disabled={busy}>
      <legend className={styles.muted}>{t("dairyRepro.vaccination.row", { value: index + 1 })}</legend>
      <div className={styles.vaccinationFields}>
        <label>{t("workspace.vaccineFromStock")}
          <select className="form-select form-select-sm" value={row.vaccine} required
            onChange={event => update(row.key, { vaccine: event.target.value, name: "" })}>
            <option value="">{t("reproduction.select")}</option>
            {vaccines.map(vaccine => <option key={vaccine.id} value={vaccine.id} disabled={!vaccine.configured}>{vaccine.name}</option>)}
            <option value={EXTERNAL}>{t("dairyRepro.vaccination.external")}</option>
          </select>
        </label>
        {row.vaccine === EXTERNAL && <label>{t("workspace.vaccineNameExternalAdministration")}
          <input className="form-control form-control-sm" value={row.name} maxLength={100} required
            onChange={event => update(row.key, { name: event.target.value })}/>
        </label>}
        <label>{t("workspace.administeredDoseMl")}
          <input className="form-control form-control-sm" type="number" min="0.01" max="9999.99" step="0.01" value={row.dose}
            required={row.vaccine !== EXTERNAL} onChange={event => update(row.key, { dose: event.target.value })}/>
        </label>
        <label>{t("reproduction.doseType")}
          <select className="form-select form-select-sm" value={row.type}
            onChange={event => update(row.key, { type: event.target.value as DairyVaccineDoseType })}>
            {dairyVaccineDoseTypes.map(value => <option key={value} value={value}>{t(doseLabels[value])}</option>)}
          </select>
        </label>
        {rows.length > 1 && <button className={styles.iconButton} type="button"
          aria-label={t("dairyRepro.vaccination.remove", { value: index + 1 })}
          onClick={() => { setRows(current => current.filter(item => item.key !== row.key)); setError(""); }}>
          <Trash2 size={16} aria-hidden="true"/>
        </button>}
      </div>
    </fieldset>)}
    <div><button className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1" type="button" disabled={busy || rows.length >= MAX_DOSES}
      onClick={() => { const row = blank(nextRow.current++); setRows(current => [...current, row]); }}>
      <Plus size={16} aria-hidden="true"/>{t("dairyRepro.vaccination.add")}
    </button></div>
    <label>{t("reproduction.observations")}
      <textarea className="form-control form-control-sm" rows={2} maxLength={2000} value={notes} disabled={busy}
        onChange={event => setNotes(event.target.value)}/>
    </label>
    {error && <p role="alert" className="text-danger mb-0">{error}</p>}
    <div className="d-flex justify-content-end"><button type="submit" className="btn btn-success" disabled={busy}>
      {t(busy ? "reproduction.saving" : "reproduction.save")}
    </button></div>
  </form>;

  if (!inline) return <Modal isOpen variant="reproduction" title={title} onClose={() => { if (!submitting.current) onClose(); }}>{form}</Modal>;
  return <section ref={panel} className={`${styles.panel} ${styles.launchStep} ${styles.protocolChoice}`} aria-label={title}>
    <div className="d-flex gap-2 justify-content-between align-items-center">
      <h2 className={styles.stepTitle}><b>3</b>{title}</h2>
      <button type="button" className={styles.iconButton} aria-label={t("reproduction.cancel")} onClick={onClose} disabled={busy}><X size={16} aria-hidden="true"/></button>
    </div>
    {form}
  </section>;
}
