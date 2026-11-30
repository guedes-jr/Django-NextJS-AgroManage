import type { TranslationKey } from "@/lib/locale";
import type { DairyAction, DairyNextStep, DairySituation } from "@/services/dairyReproductionService";

type T = (key: TranslationKey, values?: Record<string, string | number>) => string;

export const situationTone = (situation: DairySituation): "success" | "warning" | "danger" | "info" | undefined =>
  ["lactating_pregnant", "dry_pregnant", "pregnant"].includes(situation) ? "success"
    : ["in_heat", "prepartum"].includes(situation) ? "warning"
    : ["inseminated", "in_protocol", "ready"].includes(situation) ? "info" : undefined;

export function day(value: string | null | undefined, language: string) {
  return value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(language) : "—";
}

export function shortDay(value: string, language: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(language, { day: "2-digit", month: "2-digit" });
}

export function number(value: string | number | null | undefined, language: string, digits = 1) {
  if (value === null || value === undefined || value === "") return "—";
  return Number(value).toLocaleString(language, { maximumFractionDigits: digits });
}

export function stepLabel(step: DairyNextStep, t: T) {
  if (!step) return "—";
  const label = t(`dairyRepro.step.${step.kind}` as TranslationKey);
  return step.kind === "protocol_step" && step.title ? `${label}: ${step.title}` : label;
}

export function stepWhen(step: DairyNextStep, today: string, language: string, t: T) {
  if (!step) return "";
  return step.date === today ? t("dairyRepro.today") : shortDay(step.date, language);
}

export const situationLabel = (situation: DairySituation, t: T) => t(`dairyRepro.situation.${situation}` as TranslationKey);
export const actionLabel = (action: DairyAction, t: T) => t(`dairyRepro.action.${action}` as TranslationKey);
export const actionHint = (action: DairyAction, t: T) => t(`dairyRepro.actionHint.${action}` as TranslationKey);

export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
