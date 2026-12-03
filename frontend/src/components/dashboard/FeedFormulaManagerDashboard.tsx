"use client";
import { ownerSegment } from "@/lib/segments";
import { useCattleSegment } from "@/components/cattle/CattleSegmentContext";
import { cattleHome } from "@/services/cattleNavigation";

import { useMemo, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { isAxiosError } from "axios";
import { ArrowLeft, ChevronRight, Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { apiClient } from "@/services/api";
import { useOrganizationLocale } from "@/lib/locale";
import styles from "./feed-production.module.css";

type FormulaIngredient = {
  item: string | number;
  item_nome?: string;
  percentual: number | string;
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
};

type InventoryItem = { id: number; nome: string };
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
      setFormulas(list);
      setInventoryItems(resItems.data || []);
      setProductions(resProductions.data.results || resProductions.data || []);
      setDraft(current => {
        const id = keepId ?? current.id;
        const match = id ? list.find(row => row.id === id) : undefined;
        if (match) return structuredClone(match);
        if (!id && (current.nome || current.ingredientes.length)) return current;
        return list[0] ? structuredClone(list[0]) : newDraft(resItems.data || []);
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

  function newDraft(items = inventoryItems): Formula {
    const next = blank(species, owner);
    if (items[0]) next.ingredientes = [{ item: items[0].id, item_nome: items[0].nome, percentual: "" }];
    return next;
  }

  const total = useMemo(() => draft.ingredientes.reduce((sum, row) => sum + (Number(String(row.percentual).replace(",", ".")) || 0), 0), [draft]);
  const totalOk = Math.abs(total - 100) < 0.06;
  const ready = totalOk && !!draft.nome.trim();

  const change = (patch: Partial<Formula>) => { setDraft(current => ({ ...current, ...patch })); setError(""); setNotice(""); setConfirmDelete(false); };
  const setRow = (idx: number, patch: Partial<FormulaIngredient>) => change({ ingredientes: draft.ingredientes.map((row, i) => i === idx ? { ...row, ...patch } : row) });
  const addRow = () => {
    const used = new Set(draft.ingredientes.map(row => String(row.item)));
    const item = inventoryItems.find(row => !used.has(String(row.id))) ?? inventoryItems[0];
    change({ ingredientes: [...draft.ingredientes, { item: item?.id ?? "", item_nome: item?.nome, percentual: "" }] });
  };

  const load = (formula?: Formula) => {
    setDraft(formula ? structuredClone(formula) : newDraft());
    setError(""); setNotice(""); setConfirmDelete(false);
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
    if (!name) { setError(t("inventory.formulas.nameError")); return; }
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
      setNotice(t("inventory.formulas.savedMessage", { name }));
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
    return inventoryItems.filter(row => !used.has(String(row.id)));
  };

  if (loading && formulas.length === 0 && inventoryItems.length === 0) {
    return <p role="status" className={styles.emptyText}>{t("inventory.formulas.loading")}</p>;
  }

  return (
    <div className={styles.page} ref={top}>
      <header className={styles.header}>
        <div>
          <nav><Link href={factoryPath}>{t("inventory.feed.breadcrumb")}</Link><ChevronRight /> <strong>{t("inventory.formulas.breadcrumbFormulas")}</strong></nav>
          <h1>{t("inventory.formulas.title")}{speciesLabel ? ` — ${speciesLabel}` : ""}</h1>
          <p>{t("inventory.formulas.description")}</p>
        </div>
        <Link href={factoryPath} className={styles.backLink}><ArrowLeft />{t("inventory.formulas.backToFactory")}</Link>
      </header>

      {notice && <div role="status" className={styles.success}>{notice}</div>}

      <div className={styles.layout}>
        <main>
          <section className={styles.card}>
            <div className={styles.formulaFields}>
              <label>{t("inventory.formulas.name")}<input value={draft.nome} onChange={e => change({ nome: e.target.value })} /></label>
              <label>{t("inventory.formulas.optionalDescription")}<input value={draft.descricao} onChange={e => change({ descricao: e.target.value })} /></label>
              <label>{t("inventory.formulas.generatedItem")}
                <select value={draft.item_final ?? ""} onChange={e => change({ item_final: Number(e.target.value) || null })}>
                  <option value="">{t("inventory.formulas.selectStockItem")}</option>
                  {inventoryItems.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                </select>
                <small>{t("inventory.formulas.stockEntryHelp")}</small>
              </label>
            </div>

            <h2 className={styles.subTitle}>{t("inventory.formulas.composition")}</h2>
            <p className={styles.subText}>{t("inventory.formulas.compositionHelp")}</p>
            <div className={styles.compHead}><span>{t("inventory.formulas.ingredient")}</span><span>{t("inventory.formulas.percent")}</span><span /></div>
            {draft.ingredientes.map((row, idx) => (
              <div key={idx} className={styles.compRow}>
                <select aria-label={t("inventory.formulas.ingredient")} value={String(row.item)} onChange={e => setRow(idx, { item: Number(e.target.value) || "", item_nome: inventoryItems.find(item => String(item.id) === e.target.value)?.nome })}>
                  {row.item === "" && <option value="">{t("inventory.formulas.selectIngredient")}</option>}
                  {!inventoryItems.some(item => String(item.id) === String(row.item)) && row.item !== "" && <option value={String(row.item)}>{row.item_nome}</option>}
                  {itemOptions(row.item).map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}
                </select>
                <input aria-label={t("inventory.formulas.percent")} inputMode="decimal" placeholder="0" value={String(row.percentual)} onChange={e => setRow(idx, { percentual: e.target.value })} />
                <button type="button" title={t("inventory.products.remove")} aria-label={t("inventory.products.remove")} onClick={() => change({ ingredientes: draft.ingredientes.filter((_, i) => i !== idx) })}><Trash2 /></button>
              </div>
            ))}
            {draft.ingredientes.length === 0 && <p className={styles.emptyText}>{t("inventory.formulas.noneAdded")}</p>}
            <button type="button" className={styles.addRow} onClick={addRow} disabled={!inventoryItems.length}><Plus />{t("inventory.formulas.addIngredient")}</button>
            <div className={styles.totalLine}>
              {t("inventory.formulas.total")} <b data-ok={totalOk}>{number(total)} %{totalOk ? " ✓" : ""}</b>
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
            <thead><tr><th>{t("inventory.formulas.colFormula")}</th><th>{t("inventory.formulas.colDescription")}</th><th>{t("inventory.formulas.colComposition")}</th><th>{t("inventory.formulas.colProduced")}</th><th /></tr></thead>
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
                      {Math.abs(sum - 100) >= 0.06 && <span data-ok="false">{t("inventory.formulas.incomplete")}</span>}
                    </td>
                    <td><b>{number(h?.kg ?? 0, 0)} kg</b><small>{t("inventory.formulas.productionsCount", { count: (h?.count ?? 0).toLocaleString(language) })}{h?.last ? ` · ${t("inventory.formulas.lastProduction", { date: new Date(h.last).toLocaleDateString(language) })}` : ""}</small></td>
                    <td><div className={styles.rowActions}><button type="button" onClick={() => load(row)}><Pencil size={13} /> {t("inventory.formulas.edit")}</button></div></td>
                  </tr>
                );
              }) : <tr><td colSpan={5} className={styles.empty}>{t("inventory.formulas.notFound")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
