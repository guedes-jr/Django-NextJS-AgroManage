"use client";

import { useOrganizationLocale } from "@/lib/locale";
import { ReproducaoModal, type ModalField } from "@/components/reproducao/ReproducaoModal";
import { dairyReproduction, type DairyProtocolStage as Stage } from "@/services/dairyReproductionService";
import { day, localToday } from "./dairyLabels";

export function DairyProtocolStage({ animal, stage, inline, onClose, onSaved, onBusyChange }: {
  animal: { id: string; farm: string }; stage: Stage; inline: boolean;
  onClose: () => void; onSaved: () => void; onBusyChange?: (busy: boolean) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const today = localToday();
  const earliestReschedule = stage.start_date > today ? stage.start_date : today;
  const performed = (values: Record<string, string>) => values.outcome === "done";
  const rescheduled = (values: Record<string, string>) => values.outcome === "rescheduled";
  const fields: ModalField[] = [
    { name: "outcome", type: "select", choices: true, required: true, colSpan: "full", label: t("dairyRepro.stage.outcome"),
      options: [{ value: "done", label: t("dairyRepro.stage.done") }, { value: "rescheduled", label: t("dairyRepro.stage.notDone") }] },
    { name: "performed_date", type: "date", label: t("dairyRepro.stage.performedOn"), initialValue: today, required: true,
      min: stage.start_date, max: today, showIf: performed },
    { name: "cost", type: "number", label: t("dairyRepro.stage.cost"), min: 0, max: "99999999.99", step: "0.01", showIf: performed },
    { name: "reschedule_date", type: "date", label: t("dairyRepro.stage.reschedule"), required: true, min: earliestReschedule,
      hint: t("dairyRepro.stage.rescheduleHint"), showIf: rescheduled },
    { name: "notes", type: "text", label: t("dairyRepro.stage.reason"), maxLength: 1000, showIf: rescheduled },
  ];
  const scheduled = t("dairyRepro.stage.scheduled", { date: day(stage.date, language) });
  return <ReproducaoModal open inline={inline} title={stage.title} subtitle={stage.instructions !== stage.title && stage.instructions
    ? `${scheduled} · ${stage.instructions}` : scheduled} fields={fields} onClose={onClose} onBusyChange={onBusyChange}
    confirmWhen={values => performed(values) || rescheduled(values)}
    onConfirm={async values => {
      const done = values.outcome === "done";
      await dairyReproduction.protocolStage(animal.id, animal.farm, {
        step: stage.step, expected_date: stage.date, outcome: done ? "done" : "rescheduled",
        date: done ? values.performed_date : values.reschedule_date,
        ...(done && values.cost ? { cost: values.cost } : {}),
        ...(!done && values.notes ? { notes: values.notes } : {}),
      });
      onSaved();
    }}/>;
}
