"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ListFilter } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import styles from "./page.module.css";

const sizes = [10, 25, 50, 100, 1000];
const labels = {
  "pt-BR": { perPage: "Itens por página", showing: "Exibindo", of: "de", records: "registros", page: "Página", pages: "páginas", first: "Primeira página", last: "Última página", previous: "Página anterior", next: "Próxima página", navigation: "Paginação da tabela" },
  "pt-PT": { perPage: "Itens por página", showing: "A apresentar", of: "de", records: "registos", page: "Página", pages: "páginas", first: "Primeira página", last: "Última página", previous: "Página anterior", next: "Página seguinte", navigation: "Paginação da tabela" },
  en: { perPage: "Items per page", showing: "Showing", of: "of", records: "records", page: "Page", pages: "pages", first: "First page", last: "Last page", previous: "Previous page", next: "Next page", navigation: "Table pagination" },
  es: { perPage: "Elementos por página", showing: "Mostrando", of: "de", records: "registros", page: "Página", pages: "páginas", first: "Primera página", last: "Última página", previous: "Página anterior", next: "Página siguiente", navigation: "Paginación de la tabla" },
} as const;

export function useReportPage<T>(items: T[]) {
  const [selection, setSelection] = useState({ items, page: 0, size: 10 });
  const page = selection.items === items ? selection.page : 0;
  const size = selection.size;
  const setPage = (next: number) => setSelection({ items, page: next, size });
  const setSize = (next: number) => { if (sizes.includes(next)) setSelection({ items, page: 0, size: next }); };
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.max(0, Math.min(page, pages - 1));
  return { rows: items.slice(current * size, (current + 1) * size), page: current, pages, total: items.length, size, setPage, setSize };
}

export function ReportPageSize({ size, setSize }: { size: number; setSize: (size: number) => void }) {
  const { language } = useOrganizationLocale();
  const text = labels[language];
  return <label className={styles.pageSize}><ListFilter size={16} aria-hidden="true"/><span>{text.perPage}</span><select value={size} onChange={event => setSize(Number(event.target.value))} aria-label={text.perPage}>{sizes.map(value => <option key={value} value={value}>{new Intl.NumberFormat(language).format(value)}</option>)}</select></label>;
}

export function ReportPagination({ page, pages, total, size, setPage }: { page: number; pages: number; total: number; size: number; setPage: (page: number) => void }) {
  const { language } = useOrganizationLocale();
  const text = labels[language];
  const format = new Intl.NumberFormat(language);
  const numbers = Array.from(new Set([0, page - 1, page, page + 1, pages - 1])).filter(value => value >= 0 && value < pages).sort((a, b) => a - b);
  return <nav className={styles.reportPager} aria-label={text.navigation}>
    <div className={styles.pageSummary}><strong>{text.showing} {format.format(total ? page * size + 1 : 0)}–{format.format(Math.min((page + 1) * size, total))}</strong><span>{text.of} {format.format(total)} {text.records} · {format.format(pages)} {text.pages}</span></div>
    <div className={styles.pageNavigation}>
      <button type="button" disabled={page === 0} onClick={() => setPage(0)} aria-label={text.first} title={text.first}><ChevronsLeft size={16}/></button>
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label={text.previous} title={text.previous}><ChevronLeft size={16}/></button>
      {numbers.map((value, index) => <span className={styles.pageNumberWrap} key={value}>{index > 0 && value - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}<button type="button" className={value === page ? styles.currentPage : undefined} aria-current={value === page ? "page" : undefined} aria-label={`${text.page} ${format.format(value + 1)}`} onClick={() => setPage(value)}>{format.format(value + 1)}</button></span>)}
      <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label={text.next} title={text.next}><ChevronRight size={16}/></button>
      <button type="button" disabled={page >= pages - 1} onClick={() => setPage(pages - 1)} aria-label={text.last} title={text.last}><ChevronsRight size={16}/></button>
    </div>
  </nav>;
}
