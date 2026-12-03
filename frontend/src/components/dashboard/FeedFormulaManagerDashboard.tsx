"use client";
import { ownerSegment } from "@/lib/segments";
import { useCattleSegment } from "@/components/cattle/CattleSegmentContext";
import { cattleHome } from "@/services/cattleNavigation";

import { useMemo, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { isAxiosError } from "axios";
import { ArrowLeft, ChevronRight, CircleCheck, Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { apiClient } from "@/services/api";
import { useOrganizationLocale } from "@/lib/locale";
import styles from "./feed-production.module.css";

type FormulaIngredient = {
  item: string | number;
  item_nome?: string;
  percentual: number | string;
  proteina_bruta?: string | null;
};

type Formula = {
  id?: number;
  nome: string;
  descricao: string;
  especie_animal?: string;
  segmento?: string;
  item_final?: number | null;
  item_final_nome?: string | null;
  ativa: boolean;
  ingredientes: FormulaIngredient[];
  proteina?: string | null;
};

type InventoryItem = { id: number; nome: string; proteina_bruta?: string | null };
type Production = { id: number; formula: number | string; data_producao: string; quantidade_real: string; status: string };

interface FeedFormulaManagerDashboardProps {
  species?: string;
}

const blank = (species?: string, owner?: string | null): Formula => ({
  nome: "", descricao: "", especie_animal: species ?? "", segmento: owner ?? "", ativa: true, item_final: null, ingredientes: [],
});

export function FeedFormulaManagerDashboard({ species }: FeedFormulaManagerDashboardProps = {}) {
  const { language, t } = useOrganizationLocale();
  const segment = useCattleSegment();
  // Each segment manages only its own formulas (plus general ones).
  const owner = ownerSegment(species, segment);
  const speciesLabel = species === "bovino"
    ? (segment === "dairy" ? t("inventory.feed.dairy") : t("inventory.feed.beef"))
    : species === "suino" ? t("inventory.feed.swine") : species === "ave" ? t("inventory.feed.birds") : "";
  const factoryPath = species === "bovino"
    ? `${cattleHome(segment || "beef")}/racao/producao`
    : species ? `/home/seguimento/${species === "suino" ? "suinos" : "aves"}/racao?tab=producao` : "/home/estoque/producao-racao";

  const [formulas, setFormulas] = useState<Formula[]>([]);
  const [productions, setProductions] = useState<Production[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [draft, setDraft] = useState<Formula>(() => blank(species, owner));
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const number = (value: number, digits = 2) => value.toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const fetchData = async (keepId?: number) => {
    try {
      const params = owner ? `?segmento=${owner}` : species ? `?especie=${species}` : "";
      const [resFormulas, resItems, resProductions] = await Promise.all([
        apiClient.get(`/inventory/formulas/${params}`),
        apiClient.get("/inventory/items/all_items/", { params: owner ? { segmento: owner } : undefined }),
        apiClient.get(`/inventory/producoes/${params}`),
      ]);
      const list: Formula[] = resFormulas.data.results || resFormulas.data || [];
      const productionList: Production[] = resProductions.data.results || resProductions.data || [];
      setFormulas(list);
      setInventoryItems(resItems.data || []);
      setProductions(productionList);
      setDraft(current => {
        const id = keepId ?? current.id;
        const match = id ? list.find(row => row.id === id) : undefined;
        if (match) return structuredClone(match);
        if (!id && (current.nome || current.ingredientes.length)) return current;
        // Opens the formula chosen in the factory, otherwise the last one used in production.
        const requested = new URLSearchParams(window.location.search).get("formula");
        const lastUsed = productionList.find(row => row.status !== "cancelada")?.formula;
        const initial = list.find(row => String(row.id) === requested) ?? list.find(row => String(row.id) === String(lastUsed)) ?? list[0];
        return initial ? structuredClone(initial) : newDraft(resItems.data || []);
      });
    } catch {
      setError(t("inventory.feed.failed"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchData(), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Items produced by a formula are rations, not ingredients.
  const producedIds = useMemo(() => new Set(formulas.map(row => String(row.item_final ?? ""))), [formulas]);
  const ingredientItems = useMemo(() => inventoryItems.filter(row => !producedIds.has(String(row.id))), [inventoryItems, producedIds]);

  function newDraft(items = inventoryItems): Formula {
    const next = blank(species, owner);
    const first = items.find(row => !producedIds.has(String(row.id)));
    if (first) next.ingredientes = [{ item: first.id, item_nome: first.nome, percentual: "" }];
    return next;
  }

  // Same rule as the API: blank names become "Fórmula N".
  const defaultName = useMemo(() => {
    const label = t("inventory.formulas.defaultName"), used = new Set(formulas.map(row => row.nome));
    let next = formulas.length + 1;
    while (used.has(`${label} ${next}`)) next += 1;
    return `${label} ${next}`;
  }, [formulas, t]);
  const [editingName, setEditingName] = useState(false);
  const shownName = draft.nome.trim() || (draft.id ? "" : defaultName);

  const total = useMemo(() => draft.ingredientes.reduce((sum, row) => sum + (Number(String(row.percentual).replace(",", ".")) || 0), 0), [draft]);
  const totalOk = Math.abs(total - 100) < 0.06;
  const ready = totalOk;
  const protein = useMemo(() => {
    const rows = draft.ingredientes.map(row => ({ share: Number(String(row.percentual).replace(",", ".")) || 0, value: inventoryItems.find(item => String(item.id) === String(row.item))?.proteina_bruta ?? row.proteina_bruta }));
    if (!rows.some(row => row.value != null)) return null;
    return rows.reduce((sum, row) => sum + (row.value != null ? row.share * Number(row.value) / 100 : 0), 0);
  }, [draft, inventoryItems]);

  const change = (patch: Partial<Formula>) => { setDraft(current => ({ ...current, ...patch })); setError(""); setNotice(""); setConfirmDelete(false); };
  const setRow = (idx: number, patch: Partial<FormulaIngredient>) => change({ ingredientes: draft.ingredientes.map((row, i) => i === idx ? { ...row, ...patch } : row) });
  const addRow = () => {
    const used = new Set(draft.ingredientes.map(row => String(row.item)));
    const item = ingredientItems.find(row => !used.has(String(row.id))) ?? ingredientItems[0];
    change({ ingredientes: [...draft.ingredientes, { item: item?.id ?? "", item_nome: item?.nome, percentual: "" }] });
  };

  const load = (formula?: Formula) => {
    setDraft(formula ? structuredClone(formula) : newDraft());
    setError(""); setNotice(""); setConfirmDelete(false); setEditingName(false);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const failure = (err: unknown, fallback: string) => {
    const data = isAxiosError(err) ? err.response?.data : undefined;
    const detail = data?.error?.detail ?? data?.detail ?? data?.error ?? data;
    const flat = (value: unknown): string[] => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(flat) : value && typeof value === "object" ? Object.values(value).flatMap(flat) : [];
    return flat(detail)[0] ?? fallback;
  };

  const handleSave = async () => {
    if (saving) return;
    const name = draft.nome.trim();
    if (!totalOk) { setError(t("inventory.formulas.sumError", { percent: number(total) })); return; }
    const payload = {
      ...draft,
      nome: name,
      ingredientes: draft.ingredientes
        .filter(row => row.item !== "" && (Number(String(row.percentual).replace(",", ".")) || 0) > 0)
        .map(row => ({ item: row.item, percentual: Number(String(row.percentual).replace(",", ".")) })),
    };
    try {
      setSaving(true); setError("");
      const res = draft.id
        ? await apiClient.put(`/inventory/formulas/${draft.id}/`, payload)
        : await apiClient.post("/inventory/formulas/", payload);
      await fetchData(res.data.id);
      setEditingName(false);
      setNotice(t("inventory.formulas.savedMessage", { name: res.data.nome || name }));
    } catch (err) {
      setError(failure(err, t("inventory.formulas.saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!draft.id || saving) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    try {
      setSaving(true); setError("");
      await apiClient.delete(`/inventory/formulas/${draft.id}/`);
      setDraft(blank(species, owner));
      await fetchData();
      setNotice(t("inventory.formulas.deletedMessage"));
    } catch (err) {
      setError(failure(err, t("inventory.formulas.deleteFailed")));
    } finally {
      setSaving(false); setConfirmDelete(false);
    }
  };

  const history = useMemo(() => {
    const map = new Map<string, { kg: number; count: number; last: string }>();
    productions.filter(row => row.status !== "cancelada").forEach(row => {
      const key = String(row.formula), entry = map.get(key) ?? { kg: 0, count: 0, last: "" };
      entry.kg += Number(row.quantidade_real) || 0; entry.count += 1;
      if (row.data_producao > entry.last) entry.last = row.data_producao;
      map.set(key, entry);
    });
    return map;
  }, [productions]);

  const listed = useMemo(() => {
    const query = search.toLocaleLowerCase(language).trim();
    return formulas.filter(row => !query || row.nome.toLocaleLowerCase(language).includes(query));
  }, [formulas, search, language]);

  const itemOptions = (current: string | number) => {
    const used = new Set(draft.ingredientes.map(row => String(row.item)).filter(id => id !== String(current)));
    return ingredientItems.filter(row => !used.has(String(row.id)));
  };

  if (loading && formulas.length === 0 && inventoryItems.length === 0) {
    return <p role="status" className={styles.emptyText}>{t("inventory.formulas.loading")}</p>;
  }

  return (
    <div className={styles.page} ref={top}>
      <header className={styles.header}>
        <div>
          <nav><Link href={factoryPath}>{t("inventory.feed.breadcrumb")}</Link><ChevronRight /> <strong>{t("inventory.formulas.breadcrumbFormulas")}</strong></nav>
          <h1 className={styles.smallTitle}>{t("inventory.formulas.title")}{speciesLabel ? ` — ${speciesLabel}` : ""}</h1>
          <p>{t("inventory.formulas.description")}</p>
        </div>
        <Link href={factoryPath} className={styles.backLink}><ArrowLeft />{t("inventory.formulas.backToFactory")}</Link>
      </header>

      {notice && <div role="status" className={styles.success}><CircleCheck aria-hidden /><span>{notice}</span></div>}

      <div className={styles.layout}>
        <main>
          <section className={styles.card}>
            <div className={styles.formulaFields}>
              <div className={styles.nameField}>
                <span>{t("inventory.formulas.name")}</span>
                {editingName
                  ? <input aria-label={t("inventory.formulas.name")} autoFocus maxLength={150} placeholder={defaultName} value={draft.nome} onChange={e => change({ nome: e.target.value })} onBlur={() => setEditingName(false)} onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape") setEditingName(false); }} />
                  : <div className={styles.nameDisplay}><b data-default={!draft.nome.trim()}>{shownName}</b><button type="button" title={t("inventory.formulas.editName")} aria-label={t("inventory.formulas.editName")} onClick={() => setEditingName(true)}><Pencil /></button></div>}
                <small>{t("inventory.formulas.nameHint")}</small>
              </div>
              <label>{t("inventory.formulas.optionalDescription")}<input value={draft.descricao} onChange={e => change({ descricao: e.target.value })} /></label>
            </div>

            <h2 className={styles.subTitle}>{t("inventory.formulas.composition")}</h2>
            <p className={styles.subText}>{t("inventory.formulas.compositionHelp")}</p>
            <div className={styles.compHead}><span>{t("inventory.formulas.ingredient")}</span><span>{t("inventory.formulas.percent")}</span><span /></div>
            {draft.ingredientes.map((row, idx) => (
              <div key={idx} className={styles.compRow}>
                <select aria-label={t("inventory.formulas.ingredient")} value={String(row.item)} onChange={e => setRow(idx, { item: e.target.value, item_nome: inventoryItems.find(item => String(item.id) === e.target.value)?.nome })}>
                  {row.item === "" && <option value="">{t("inventory.formulas.selectIngredient")}</option>}
                  {!ingredientItems.some(item => String(item.id) === String(row.item)) && row.item !== "" && <option value={String(row.item)}>{row.item_nome}</option>}
                  {itemOptions(row.item).map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                </select>
                <input aria-label={t("inventory.formulas.percent")} inputMode="decimal" placeholder="0" value={percentText(row.percentual)} onChange={e => setRow(idx, { percentual: e.target.value })} />
                <button type="button" title={t("inventory.products.remove")} aria-label={t("inventory.products.remove")} onClick={() => change({ ingredientes: draft.ingredientes.filter((_, i) => i !== idx) })}><Trash2 /></button>
              </div>
            ))}
            {draft.ingredientes.length === 0 && <p className={styles.emptyText}>{t("inventory.formulas.noneAdded")}</p>}
            <button type="button" className={styles.addRow} onClick={addRow} disabled={!ingredientItems.length}><Plus />{t("inventory.formulas.addIngredient")}</button>
            <div className={styles.totalLine}>
              <span>{t("inventory.formulas.total")} <b data-ok={totalOk}>{number(total)} %{totalOk ? " ✓" : ""}</b></span>
              <span>{t("inventory.feed.protein")} <b data-tone="neutral">{protein == null ? "—" : `${number(protein, 1)}%`}</b></span>
            </div>
          </section>
        </main>
        <aside>
          <section className={styles.info}>
            <h2>{t("inventory.formulas.information")}</h2>
            <div className={styles.statusLine}><span>{t("inventory.formulas.status")}</span><b data-ok={ready}>{ready ? t("inventory.formulas.ready") : t("inventory.formulas.incomplete")}</b></div>
            <div className={styles.tipBox}><b>{t("inventory.formulas.tip")}</b><p>{t("inventory.formulas.readyTip")}</p></div>
          </section>
          <section className={styles.info}>
            {error && <p role="alert" className={styles.formError}>{error}</p>}
            {draft.id && <button type="button" className={styles.deleteBtn} disabled={saving} onClick={() => void handleDelete()}>{confirmDelete ? t("inventory.formulas.confirmDelete") : t("inventory.formulas.delete")}</button>}
            <button type="button" className={styles.saveBtn} disabled={saving} onClick={() => void handleSave()}><Save />{saving ? t("inventory.formulas.saving") : t("inventory.formulas.save")}</button>
          </section>
        </aside>
      </div>

      <section className={styles.card}>
        <div className={styles.reportHead}>
          <h2>{t("inventory.formulas.registered")}</h2>
          <div>
            <span className={styles.searchBox}><Search /><input placeholder={t("inventory.formulas.search")} value={search} onChange={e => setSearch(e.target.value)} /></span>
            <button type="button" className={styles.linkBtn} onClick={() => load()}><Plus />{t("inventory.formulas.new")}</button>
          </div>
        </div>
        <div className={styles.tableWrap}>
          <table>
            <thead><tr><th>{t("inventory.formulas.colFormula")}</th><th>{t("inventory.formulas.colDescription")}</th><th>{t("inventory.formulas.colComposition")}</th><th>{t("inventory.formulas.colProtein")}</th><th>{t("inventory.formulas.colProduced")}</th><th /></tr></thead>
            <tbody>
              {listed.length ? listed.map(row => {
                const sum = row.ingredientes.reduce((acc, item) => acc + Number(item.percentual || 0), 0);
                const h = history.get(String(row.id));
                return (
                  <tr key={row.id} className={row.id === draft.id ? styles.selectedRow : undefined}>
                    <td><b>{row.nome}</b></td>
                    <td>{row.descricao || "—"}</td>
                    <td className={styles.composition}>
                      {row.ingredientes.map(item => `${item.item_nome} ${number(Number(item.percentual), 1)}%`).join(" · ") || "—"}
                    </td>
                    <td className={styles.composition}>
                      {row.proteina != null ? `${number(Number(row.proteina), 1)}%` : "—"}
                      {Math.abs(sum - 100) >= 0.06 && <span data-ok="false">{t("inventory.formulas.incomplete")}</span>}
                    </td>
                    <td><b>{number(h?.kg ?? 0, 0)} kg</b><small>{t("inventory.formulas.productionsCount", { count: (h?.count ?? 0).toLocaleString(language) })}{h?.last ? ` · ${t("inventory.formulas.lastProduction", { date: new Date(h.last).toLocaleDateString(language) })}` : ""}</small></td>
                    <td><div className={styles.rowActions}><button type="button" onClick={() => load(row)}><Pencil size={13} /> {t("inventory.formulas.edit")}</button></div></td>
                  </tr>
                );
              }) : <tr><td colSpan={6} className={styles.empty}>{t("inventory.formulas.notFound")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// Shows stored percentages the way people type them: 50, 9,5 (no trailing zeros).
function percentText(value: number | string) {
  const text = String(value);
  if (!/^\d+\.\d+$/.test(text)) return text;
  return text.replace(/0+$/, "").replace(/\.$/, "").replace(".", ",");
}
