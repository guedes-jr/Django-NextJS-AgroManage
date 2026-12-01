"use client";

import { useEffect, useState } from "react";
import { ReproducaoModal } from "@/components/reproducao/ReproducaoModal";
import { cattleService } from "@/services/cattleService";
import { cattleOperations, type StockLotOption } from "@/services/cattleOperationsService";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { day, localToday } from "./dairyLabels";

export type GroupMode = "mating" | "diagnosis" | "dry_off" | "birth";
export type GroupAnimal = { id: string; identifier: string; farm: string };

/** Group procedure for 2 to 20 dairy animals of one farm: review first, then confirm (backend dairy_group_events). */
export function DairyGroupProcedure({ mode, animals, canUseSemenStock, inline = false, onClose, onDone, onBusyChange }: {
  mode: GroupMode; animals: GroupAnimal[]; canUseSemenStock: boolean; inline?: boolean; onClose: () => void; onDone: () => void; onBusyChange?: (busy: boolean) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const [semenLots, setSemenLots] = useState<StockLotOption[]>([]);
  const [review, setReview] = useState<{ token: string; description: string } | null>(null);
  const results = { positive: t("workspace.positive"), negative: t("workspace.negative") };
  const methods: Record<string, string> = { ai: t("swineReproduction.artificialInsemination"), iatf: "IATF", natural: t("swineReproduction.naturalMating") };
  const today = localToday();
  const stillborn = t("dairyRepro.stillborn");
  const title = t("dairyRepro.groupTitle", { procedure: t(`dairyRepro.group.${mode}` as TranslationKey), count: animals.length });

  useEffect(() => {
    if (mode !== "mating" || !canUseSemenStock) return;
    let active = true;
    cattleOperations.dairySemenLots().then(lots => { if (active) setSemenLots(lots); }).catch(() => { if (active) setSemenLots([]); });
    return () => { active = false; };
  }, [mode, canUseSemenStock]);

  return <ReproducaoModal key={review ? "confirm-group" : "prepare-group"} open inline={inline} onBusyChange={onBusyChange} closeOnConfirm={false}
    title={title} subtitle={review?.description ?? animals.map(animal => animal.identifier).join(", ")}
    fields={review ? [] : mode === "diagnosis" ? [
      { name: "diagnosis_date", label: t("reproduction.diagnosisDate"), type: "date", required: true, initialValue: today, max: today },
      { name: "result", label: t("reproduction.result"), type: "select", required: true, options: Object.entries(results).map(([value, label]) => ({ value, label })) },
    ] : [
      { name: "date", label: t("lotReport.date"), type: "date", required: true, initialValue: today, max: today },
      ...(mode === "mating" ? [
        { name: "operation", label: t("workspace.method"), type: "select" as const, choices: true, required: true, initialValue: "ai",
          options: Object.entries(methods).map(([value, label]) => ({ value, label })) },
        ...(canUseSemenStock ? [
          { name: "semen_origin", label: t("dairyRepro.form.semenOrigin"), type: "select" as const, choices: true, required: true, initialValue: "external",
            showIf: (values: Record<string, string>) => ["ai", "iatf"].includes(values.operation),
            options: [{ value: "external", label: t("dairyRepro.form.externalSemen") }, { value: "stock", label: t("dairyRepro.form.stockSemen") }] },
          { name: "semen_lot", label: t("dairyRepro.form.semenLot"), type: "select" as const, required: true,
            showIf: (values: Record<string, string>) => values.operation !== "natural" && values.semen_origin === "stock",
            options: semenLots.map(lot => ({ value: lot.id, label: lot.label })) },
          { name: "semen_quantity", label: t("workspace.quantityInStockUnits"), type: "number" as const, min: 0.01, step: 0.01, required: true, initialValue: "1",
            showIf: (values: Record<string, string>) => values.operation !== "natural" && values.semen_origin === "stock" },
        ] : []),
        { name: "sire_info", label: t("workspace.bullSemenIdentification"), type: "text" as const, required: true, maxLength: 100,
          showIf: (values: Record<string, string>) => !canUseSemenStock || values.operation === "natural" || values.semen_origin !== "stock" },
      ] : []),
      ...(mode === "birth" ? animals.flatMap(animal => {
        const alive = (values: Record<string, string>) => values[`outcome_${animal.id}`] === "alive";
        return [
          { name: `outcome_${animal.id}`, label: `${animal.identifier} · ${t("reproduction.result")}`, type: "select" as const, required: true,
            options: [{ value: "alive", label: t("workspace.liveBirth") }, { value: "stillborn", label: stillborn }] },
          { name: `calf_${animal.id}`, label: t("workspace.calfEarTagLiveBirth"), type: "text" as const, required: true, showIf: alive, maxLength: 50 },
          { name: `gender_${animal.id}`, label: t("workspace.calfSex"), type: "select" as const, required: true, showIf: alive,
            options: [{ value: "F", label: t("workspace.female") }, { value: "M", label: t("workspace.male") }] },
        ];
      }) : []),
      { name: "notes", label: t("reproduction.observations"), type: "textarea", required: mode === "dry_off", maxLength: 2000 },
    ]}
    confirmLabel={review ? t("reproduction.save") : t("workspace.reviewPreview")}
    onClose={() => { setReview(null); onClose(); }}
    onConfirm={async values => {
      if (review) {
        await (mode === "diagnosis" ? cattleService.confirmDairyDiagnosis(review.token) : cattleService.confirmDairyGroupEvent(review.token));
        setReview(null);
        onDone();
        return;
      }
      const selection = { farm: animals[0].farm, animals: animals.map(animal => animal.id) };
      const calvings = mode === "birth" ? animals.map(animal => {
        const outcome = values[`outcome_${animal.id}`];
        return { animal: animal.id, outcome, calf_identifier: outcome === "alive" ? values[`calf_${animal.id}`] : "",
          calf_gender: outcome === "alive" ? values[`gender_${animal.id}`] : null };
      }) : undefined;
      const data = mode === "diagnosis"
        ? await cattleService.reviewDairyDiagnosis({ ...selection, diagnosis_date: values.diagnosis_date, result: values.result })
        : await cattleService.reviewDairyGroupEvent({ ...selection, operation: mode === "mating" ? values.operation : mode,
            date: values.date, sire_info: values.sire_info || "", notes: values.notes || "", calvings,
            ...(values.semen_lot ? { semen_lot: values.semen_lot, semen_quantity: values.semen_quantity } : {}) });
      const details = mode === "diagnosis" ? [results[values.result as keyof typeof results], day(values.diagnosis_date, language)]
        : [day(values.date, language), methods[values.operation ?? ""], values.sire_info, values.notes,
            semenLots.find(lot => lot.id === values.semen_lot)?.label, values.semen_quantity ? t("dairyRepro.perAnimal", { quantity: values.semen_quantity }) : ""].filter(Boolean);
      const reviewed = data.animals.map(animal => {
        const calving = calvings?.find(row => row.animal === animal.id);
        return calving ? `${animal.identifier}: ${calving.outcome === "alive" ? `${calving.calf_identifier} (${calving.calf_gender})` : stillborn}` : animal.identifier;
      });
      setReview({ token: data.preview_token, description: [...details, ...reviewed].join(" · ") });
    }}/>;
}
