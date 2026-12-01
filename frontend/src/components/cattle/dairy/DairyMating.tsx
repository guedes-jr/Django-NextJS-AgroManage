"use client";

import { useEffect, useState } from "react";
import { ReproducaoModal, type ModalField } from "@/components/reproducao/ReproducaoModal";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleOperations, type StockLotOption } from "@/services/cattleOperationsService";
import { cattleService } from "@/services/cattleService";
import { localToday } from "./dairyLabels";

export function DairyMating({ animal, inline, canUseStock, onClose, onSaved, onBusyChange }: {
  animal: { id: string; farm: string };
  inline: boolean;
  canUseStock: boolean;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useOrganizationLocale();
  const today = localToday();
  const [day, setDay] = useState(today);
  const [method, setMethod] = useState("");
  const [usingStock, setUsingStock] = useState(false);
  const [stock, setStock] = useState<{ day: string; lots: StockLotOption[]; failed?: boolean }>();
  const stockDay = canUseStock && method === "ai" && usingStock && day && day <= today ? day : "";

  useEffect(() => {
    if (!stockDay) return;
    const controller = new AbortController();
    cattleOperations.dairySemenLots(stockDay, controller.signal)
      .then(lots => { if (!controller.signal.aborted) setStock({ day: stockDay, lots }); })
      .catch(() => { if (!controller.signal.aborted) setStock({ day: stockDay, lots: [], failed: true }); });
    return () => controller.abort();
  }, [stockDay]);

  const currentStock = stock?.day === stockDay ? stock : undefined;
  const hasMethod = (values: Record<string, string>) => !!values.mating_type;
  const artificial = (values: Record<string, string>) => values.mating_type === "ai";
  const fromStock = (values: Record<string, string>) => artificial(values) && values.semen_origin === "stock";
  const external = (values: Record<string, string>) => artificial(values) && !fromStock(values);
  const fields: ModalField[] = [
    { name: "mating_type", label: t("dairyRepro.form.matingMethod"), type: "select", choices: true, required: true, colSpan: "full",
      options: [{ value: "ai", label: t("swineReproduction.artificialInsemination") }, { value: "natural", label: t("swineReproduction.naturalMating") }] },
    ...(canUseStock ? [{
      name: "semen_origin", label: t("dairyRepro.form.semenOrigin"), type: "select" as const, choices: true, required: true, colSpan: "full" as const,
      initialValue: "external", showIf: artificial, options: [
        { value: "external", label: t("dairyRepro.form.externalSemen") },
        { value: "stock", label: t("dairyRepro.form.stockSemen") },
      ],
    }] : []),
    { name: "mating_date", label: t("dairyRepro.form.date"), type: "date", initialValue: today, max: today, required: true, showIf: hasMethod },
    { name: "bull", label: t("dairyRepro.form.bullName"), type: "text", maxLength: 100, required: true, showIf: values => values.mating_type === "natural" },
    { name: "sire_info", label: t("dairyRepro.form.semenName"), type: "text", maxLength: 100, required: true, showIf: external },
    { name: "semen_dose_cost", label: t("dairyRepro.form.doseCost"), type: "number", min: 0, max: "99999999.99", step: "0.01", showIf: external },
    { name: "semen_lot", label: t("dairyRepro.form.semenLot"), type: "select", required: true, showIf: fromStock,
      autocomplete: { invalidOptionMessage: t("dairyRepro.form.chooseListedSemen") },
      options: currentStock?.lots.map(lot => ({ value: lot.id, label: lot.label })) },
    { name: "semen_quantity", label: t("dairyRepro.form.semenDoses"), type: "number", min: "0.01", max: "99999999.99", step: "0.01",
      initialValue: "1", required: true, showIf: fromStock },
    { name: "inseminator", label: t("dairyRepro.form.inseminator"), type: "text", maxLength: 100, showIf: artificial },
  ];
  const stockStatus = stockDay && (!currentStock ? t("dairyRepro.loading") : currentStock.failed ? t("reproduction.submitFailed")
    : !currentStock.lots.length ? t("dairyRepro.form.noSemenLots") : undefined);
  return <ReproducaoModal open inline={inline} title={t("dairyRepro.action.mating")} subtitle={stockStatus || undefined}
    fields={fields} fieldColumns={inline ? 4 : undefined} onBusyChange={onBusyChange} onClose={onClose}
    onFieldChange={(name, value) => {
      if (name === "mating_date") setDay(value);
      if (name === "semen_origin") setUsingStock(value === "stock");
      if (name === "mating_type") setMethod(value);
    }}
    onConfirm={async values => {
      if (values.mating_type === "natural") {
        await cattleService.action("animals", animal.id, "register-mating", {
          mating_date: values.mating_date, mating_type: "natural", sire_info: values.bull,
        }, { production: "dairy", farm: animal.farm });
      } else {
        await cattleService.registerDairyInsemination(animal.id, animal.farm, values);
      }
      onSaved();
    }}/>;
}
