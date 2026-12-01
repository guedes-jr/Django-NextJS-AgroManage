"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError } from "@/services/cattleService";
import { dairyReproduction, type DairyAnimalRow } from "@/services/dairyReproductionService";
import { Pager } from "./DairyHerd";
import { situationLabel } from "./dairyLabels";
import styles from "./dairy-reproduction.module.css";

const PAGE_SIZE = 8;
const LIMIT = 20;

export function DairyAnimalSelect({ farm, refresh, selected, locked, onToggle }: {
  farm: string;
  refresh: number;
  selected: DairyAnimalRow[];
  locked: boolean;
  onToggle: (row: DairyAnimalRow) => void;
}) {
  const { language, t } = useOrganizationLocale();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [activeId, setActiveId] = useState("");
  const [result, setResult] = useState<{ key: string; rows: DairyAnimalRow[]; count: number; error?: string } | null>(null);
  const expanded = open && !locked;
  const query = search.trim();
  const key = JSON.stringify([farm, query, page, refresh, language]);
  const current = result?.key === key ? result : null;
  const rows = current?.rows ?? [];
  const selectedIds = new Set(selected.map(row => row.id));
  const isDisabled = (row: DairyAnimalRow) => selected.length >= LIMIT && !selectedIds.has(row.id);
  const active = rows.find(row => row.id === activeId && !isDisabled(row));
  const soleMatch = query && rows.length === 1 && !isDisabled(rows[0]) ? rows[0] : undefined;
  const optionId = (id: string) => `${listId}-${id}`;

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await dairyReproduction.animals({ farm, phase: "all", search: query, page, page_size: PAGE_SIZE }, controller.signal);
        if (!controller.signal.aborted) setResult({ key, rows: data.results, count: data.count });
      } catch (reason) {
        if (!controller.signal.aborted) setResult({ key, rows: [], count: 0, error: cattleError(reason, language) });
      }
    }, query ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [expanded, farm, query, page, key, language]);

  const close = () => { setOpen(false); setActiveId(""); };
  const choose = (row: DairyAnimalRow) => {
    if (locked || isDisabled(row)) return;
    onToggle(row);
    setSearch("");
    setPage(1);
    close();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const enabled = rows.filter(row => !isDisabled(row));
      const index = enabled.findIndex(row => row.id === active?.id);
      const next = enabled[index < 0 ? (direction === 1 ? 0 : enabled.length - 1) : (index + direction + enabled.length) % enabled.length];
      if (next) {
        setActiveId(next.id);
        document.getElementById(optionId(next.id))?.scrollIntoView({ block: "nearest" });
      }
    } else if (event.key === "Enter" && expanded) {
      const match = active ?? soleMatch;
      if (!match) return;
      event.preventDefault();
      choose(match);
    }
  };

  return <div className={styles.animalSelect} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <div className={styles.animalSelectField}>
      <Search size={16} aria-hidden="true"/>
      <input ref={input} className="form-control" type="text" role="combobox" autoComplete="off" maxLength={100} disabled={locked}
        aria-label={t("dairyRepro.launch.search")} placeholder={t("dairyRepro.launch.search")}
        aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active ? optionId(active.id) : undefined} value={search}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
        onChange={event => { setSearch(event.target.value); setPage(1); setActiveId(""); setOpen(true); }}/>
      <button type="button" disabled={locked} aria-label={t("dairyRepro.launch.toggleAnimals")} aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined} onClick={() => {
          if (expanded) { close(); return; }
          input.current?.focus();
          setOpen(true);
        }}><ChevronDown size={18} aria-hidden="true"/></button>
    </div>
    {expanded && <div className={styles.animalDropdown}>
      <ul id={listId} className={styles.pickList} role="listbox" aria-multiselectable="true" aria-label={t("dairyRepro.launch.search")}>
        {rows.map(row => <li key={row.id} id={optionId(row.id)} role="option" aria-selected={selectedIds.has(row.id)}
          aria-disabled={isDisabled(row)} data-active={row.id === active?.id}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(row)}>
          <span className={styles.optionCheck} aria-hidden="true">{selectedIds.has(row.id) && <Check size={12}/>}</span>
          <span><strong>{row.identifier}</strong>{row.name && ` · ${row.name}`}</span>
          <small>{situationLabel(row.situation, t)} · {row.farm_name}</small>
        </li>)}
      </ul>
      {!current ? <p role="status" className={styles.empty}>{t("dairyRepro.loading")}</p>
        : current.error ? <p role="alert" className={styles.empty}>{current.error}</p>
        : !rows.length && <p role="status" className={styles.empty}>{t("dairyRepro.launch.noMatch")}</p>}
      {current && current.count > PAGE_SIZE && <Pager page={page} size={PAGE_SIZE} count={current.count}
        onPage={next => { setPage(next); setActiveId(""); input.current?.focus(); }}/>}
    </div>}
  </div>;
}
