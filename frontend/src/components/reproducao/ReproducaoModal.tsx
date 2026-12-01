"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X, Loader2, Plus, Trash2 } from "lucide-react";
import "./reproducao.css";
import { scrollToReproductionStep } from "./scrollToReproductionStep";
import { useOrganizationLocale } from "@/lib/locale";

export interface ModalField {
  name: string;
  label: string;
  type: "text" | "date" | "time" | "number" | "select" | "textarea" | "hidden" | "inventory-list";
  placeholder?: string;
  hint?: string;
  choices?: boolean;
  autocomplete?: { invalidOptionMessage: string };
  options?: { value: string; label: string }[];
  required?: boolean;
  maxLength?: number;
  colSpan?: "full" | "half";
  initialValue?: string | number;
  min?: number | string;
  max?: number | string;
  decimalMask?: boolean | ((values: Record<string, string>) => boolean);
  step?: number | string;
  disabled?: boolean;
  showIf?: (values: Record<string, string>) => boolean;
}

interface ReproducaoModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fields: ModalField[];
  confirmLabel?: string;
  closeOnConfirm?: boolean;
  inline?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onConfirm?: (data: Record<string, string>) => Promise<void>;
  onFieldChange?: (name: string, value: string) => void;
  fieldColumns?: 4;
  confirmWhen?: (values: Record<string, string>) => boolean;
}

export function ReproducaoModal({ open, ...props }: ReproducaoModalProps) {
  return open ? <ReproducaoForm key={props.title} {...props}/> : null;
}

function ReproducaoForm({
  onClose,
  title,
  subtitle,
  fields,
  confirmLabel,
  closeOnConfirm = true,
  inline = false,
  onConfirm,
  onBusyChange,
  onFieldChange,
  fieldColumns,
  confirmWhen,
}: Omit<ReproducaoModalProps, "open">) {
  const [loading, setLoading] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const lastChoice = useRef<string | null>(null);
  const { language, t } = useOrganizationLocale();
  const formValues = {
    ...Object.fromEntries(fields.map(field => [field.name, String(field.initialValue ?? "")])),
    ...edits,
  };

  const handleFieldChange = (name: string, val: string) => {
    setEdits((prev) => ({ ...prev, [name]: val }));
    onFieldChange?.(name, val);
  };

  const selectOption = (name: string, value: string) => {
    if (inline && value && value !== formValues[name]) lastChoice.current = name;
    handleFieldChange(name, value);
  };

  useEffect(() => {
    if (inline) scrollToReproductionStep(panel.current);
  }, [inline]);

  useEffect(() => {
    if (!lastChoice.current) return;
    const choice = lastChoice.current;
    lastChoice.current = null;
    const fields = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-repro-field]") ?? []);
    const index = fields.findIndex(field => field.dataset.reproField === choice);
    if (index === -1) return;
    const next = fields.slice(index + 1).find(field => field.querySelector("input:not(:disabled), select:not(:disabled), textarea:not(:disabled)"));
    if (next) scrollToReproductionStep(next, "nearest");
  }, [edits]);

  const normalizeDecimalInput = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (!digits) return "";
    return (Number(digits) / 100).toLocaleString(language, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const formatDecimalInput = normalizeDecimalInput;
  const inventoryRows = (field: ModalField) => {
    try {
      const parsed = JSON.parse(formValues[field.name] || "[]");
      return Array.isArray(parsed) && parsed.length ? parsed : [{ inventory_item: "", dose_per_animal: "" }];
    } catch {
      return [{ inventory_item: "", dose_per_animal: "" }];
    }
  };

  const updateInventoryRows = (field: ModalField, rows: Array<Record<string, string>>) => {
    handleFieldChange(field.name, JSON.stringify(rows));
  };

  const visibleFields = fields.filter((f) => !f.showIf || f.showIf(formValues));
  const canConfirm = !confirmWhen || confirmWhen(formValues);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!onConfirm || loading || !canConfirm) return;
    
    const data: Record<string, string> = {};
    visibleFields.forEach((f) => {
      const value = formValues[f.name] || "";
      data[f.name] = f.autocomplete ? f.options?.find(option => option.label === value)?.value || "" : value;
    });
    const invalidAutocomplete = visibleFields.find(field => field.autocomplete && field.required && !data[field.name]);
    if (invalidAutocomplete?.autocomplete) {
      setSubmitError(invalidAutocomplete.autocomplete.invalidOptionMessage);
      return;
    }

    setLoading(true);
    onBusyChange?.(true);
    setSubmitError("");
    try {
      await onConfirm(data);
      if (closeOnConfirm) onClose();
    } catch (error: unknown) {
      const response = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
      const firstFieldError = response && Object.values(response).find((value) => value);
      const message = response?.error || response?.detail || firstFieldError;
      setSubmitError(
        Array.isArray(message)
          ? String(message[0])
          : typeof message === "string"
            ? message
            : t("reproduction.submitFailed")
      );
    } finally {
      setLoading(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div className={inline ? undefined : "repro-modal-overlay"} onClick={(e) => { if (!inline && e.target === e.currentTarget && !loading) onClose(); }}>
      <div ref={panel} className={inline ? "repro-modal repro-modal-inline" : "repro-modal"}>
        <div className="repro-modal-header">
          <div>
            <div className="repro-modal-title">{title}</div>
            {subtitle && <div className="repro-modal-subtitle">{subtitle}</div>}
          </div>
          <button className="repro-modal-close" onClick={onClose} type="button" disabled={loading}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="repro-modal-body">
            <div className="repro-fields-grid" data-columns={fieldColumns}>
              {visibleFields.map((field) => {
                const isDecimalMask = typeof field.decimalMask === "function"
                  ? field.decimalMask(formValues)
                  : Boolean(field.decimalMask);
                return (
                <div
                  key={field.name}
                  data-repro-field={inline && field.type !== "hidden" ? field.name : undefined}
                  className="repro-field"
                  style={{
                    ...(field.colSpan === "full" ? { gridColumn: "1 / -1" } : {}),
                    ...(field.type === "hidden" ? { display: "none" } : {})
                  }}
                >
                  {field.type !== "hidden" && (
                    <label id={`modal-label-${field.name}`} htmlFor={field.choices ? undefined : `modal-${field.name}`}>
                      {field.label}
                      {field.required && <span style={{ color: "var(--destructive)", marginLeft: "2px" }}>*</span>}
                    </label>
                  )}

                  {field.type === "inventory-list" ? (
                    <div className="repro-inventory-list">
                      {inventoryRows(field).map((row: Record<string, string>, index: number, rows: Array<Record<string, string>>) => (
                        <div className="repro-inventory-row" key={`${field.name}-${index}`}>
                          <select
                            required={field.required}
                            disabled={loading || field.disabled}
                            value={row.inventory_item || ""}
                            aria-label={t("reproduction.doseAria", { field: field.label, index: index + 1 })}
                            onChange={(event) => {
                              const next = [...rows];
                              next[index] = { ...row, inventory_item: event.target.value };
                              updateInventoryRows(field, next);
                            }}
                          >
                            <option value="">{t("reproduction.select")}</option>
                            {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                          <input
                            type="number"
                            required
                            min="0.01"
                            step="0.01"
                            placeholder={t("reproduction.dosePlaceholder")}
                            value={row.dose_per_animal || ""}
                            disabled={loading || field.disabled}
                            aria-label={t("reproduction.doseAria", { field: field.label, index: index + 1 })}
                            onChange={(event) => {
                              const next = [...rows];
                              next[index] = { ...row, dose_per_animal: event.target.value };
                              updateInventoryRows(field, next);
                            }}
                          />
                          {rows.length > 1 && (
                            <button type="button" className="repro-inventory-remove" aria-label={t("reproduction.removeFieldAria", { field: field.label.toLowerCase(), index: index + 1 })} onClick={() => updateInventoryRows(field, rows.filter((_, rowIndex) => rowIndex !== index))}>
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      ))}
                      <button type="button" className="repro-inventory-add" onClick={() => updateInventoryRows(field, [...inventoryRows(field), { inventory_item: "", dose_per_animal: "" }])}>
                        <Plus size={17} /> {t("reproduction.addField", { field: field.label.toLowerCase() })}
                      </button>
                    </div>
                  ) : field.type === "select" && field.choices ? (
                    <div className="repro-choice-list" role="group" aria-labelledby={`modal-label-${field.name}`}>
                      {field.options?.map(option => <label key={option.value}>
                        <input type="radio" name={field.name} value={option.value} checked={formValues[field.name] === option.value}
                          required={field.required} disabled={loading || field.disabled} onChange={() => selectOption(field.name, option.value)}/>
                        <span>{option.label}</span>
                      </label>)}
                    </div>
                  ) : field.autocomplete ? (
                    <>
                      <input id={`modal-${field.name}`} list={`${listId}-${field.name}`} autoComplete="off"
                        placeholder={field.placeholder} value={formValues[field.name] ?? ""} required={field.required}
                        disabled={loading || field.disabled} onChange={event => {
                          const value = event.target.value;
                          if (field.options?.some(option => option.label === value)) selectOption(field.name, value);
                          else handleFieldChange(field.name, value);
                        }}/>
                      <datalist id={`${listId}-${field.name}`}>
                        {field.options?.map(option => <option key={option.value} value={option.label}/>)}
                      </datalist>
                    </>
                  ) : field.type === "select" ? (
                    <select 
                      id={`modal-${field.name}`} 
                      name={field.name} 
                      required={field.required} 
                      disabled={loading || field.disabled}
                      value={formValues[field.name] ?? ""}
                      onChange={e => selectOption(field.name, isDecimalMask ? normalizeDecimalInput(e.target.value) : e.target.value)}
                      onBlur={(e) => { if (isDecimalMask) handleFieldChange(field.name, formatDecimalInput(e.target.value)); }}
                    >
                      <option value="">{t("reproduction.select")}</option>
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "textarea" ? (
                    <textarea
                      id={`modal-${field.name}`}
                      name={field.name}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      aria-describedby={field.hint ? `modal-hint-${field.name}` : undefined}
                      required={field.required}
                      disabled={loading || field.disabled}
                      value={formValues[field.name] ?? ""}
                      onChange={(e) => handleFieldChange(field.name, isDecimalMask ? normalizeDecimalInput(e.target.value) : e.target.value)}
                      onBlur={(e) => { if (isDecimalMask) handleFieldChange(field.name, formatDecimalInput(e.target.value)); }}
                    />
                  ) : (
                    <input
                      id={`modal-${field.name}`}
                      name={field.name}
                      maxLength={field.maxLength}
                      type={isDecimalMask ? "text" : field.type}
                      inputMode={isDecimalMask ? "decimal" : undefined}
                      placeholder={field.placeholder}
                      aria-describedby={field.hint ? `modal-hint-${field.name}` : undefined}
                      required={field.required}
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      disabled={loading || field.disabled}
                      value={formValues[field.name] ?? ""}
                      onChange={(e) => handleFieldChange(field.name, isDecimalMask ? normalizeDecimalInput(e.target.value) : e.target.value)}
                      onBlur={(e) => { if (isDecimalMask) handleFieldChange(field.name, formatDecimalInput(e.target.value)); }}
                    />
                  )}
                  {field.hint && <small id={`modal-hint-${field.name}`} className="text-body-secondary">{field.hint}</small>}
                </div>
              );
              })}
            </div>
            {submitError && (
              <div role="alert" className="alert alert-danger mt-3 mb-0">
                {submitError}
              </div>
            )}
          </div>

          <div className="repro-modal-footer">
            <button type="button" className="repro-btn-secondary" onClick={onClose} disabled={loading}>
              {t("reproduction.cancel")}
            </button>
            {canConfirm && <button type="submit" className="repro-btn-primary" disabled={loading}>
              {loading ? <Loader2 size={16} className="spinner" /> : null}
              {loading ? t("reproduction.saving") : confirmLabel ?? t("reproduction.save")}
            </button>}
          </div>
        </form>
      </div>
    </div>
  );
}
