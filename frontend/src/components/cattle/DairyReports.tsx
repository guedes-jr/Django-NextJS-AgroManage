"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import Link from "next/link";
import {
  Activity, BarChart3, Beef, Bell, CalendarClock, ChartNoAxesColumn, ClipboardList, Coins, Droplets, FileSpreadsheet, FileText, FlaskConical,
  HeartPulse, LayoutGrid, Milk, PawPrint, Pill, Receipt, Scale, Search, Sheet, Target, TrendingUp, Truck, Users, Wheat,
} from "lucide-react";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { cattleError, cattleService } from "@/services/cattleService";
import { dairyReportService as service, dairyReportTabs, type DairyAnimalRow, type DairyCowRow, type DairyMilkCosts, type DairyMilkRow, type DairyReport, type DairyReportPeriod, type DairyReportTab } from "@/services/dairyReportService";
import { situationLabel, situationTone } from "./dairy/dairyLabels";
import type { DairySituation } from "@/services/dairyReproductionService";
import styles from "./dairy-reports.module.css";

const root = "/home/seguimento/pecuaria-leiteira";
const tabIcons: Record<DairyReportTab, typeof LayoutGrid> = {
  resumo: LayoutGrid, indicadores: Target, custo: Coins, vacas: PawPrint, reproducao: HeartPulse, leite: Milk,
  tanque: Truck, alimentacao: Wheat, rebanho: Users, medicamentos: Pill,
};
const periods: DairyReportPeriod[] = ["30", "90", "365", "all"];
const costFields = ["labor", "energy", "veterinary", "maintenance", "other"] as const;
const costLabels: Record<typeof costFields[number], TranslationKey> = {
  labor: "dairyReport.cost.labor", energy: "dairyReport.cost.energy", veterinary: "dairyReport.cost.veterinary",
  maintenance: "dairyReport.cost.maintenance", other: "dairyReport.cost.otherItem",
};
// Validated categorical order (light/dark tokens live in the CSS module): series 1..6.
const SERIES = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;

export function DairyReports() {
  const { t, language } = useOrganizationLocale();
  const [farms, setFarms] = useState<{ id: string; name: string }[]>([]);
  const [farm, setFarm] = useState("");
  const [tab, setTab] = useState<DairyReportTab>("resumo");
  const [period, setPeriod] = useState<DairyReportPeriod>("90");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [order, setOrder] = useState("name");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DairyReport | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [exporting, setExporting] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const query = useMemo(() => ({ tab, farm, period, search, filter, order, page, revision, language }),
    [tab, farm, period, search, filter, order, page, revision, language]);
  const [settledQuery, setSettledQuery] = useState<typeof query | null>(null);
  const loading = settledQuery !== query;
  const canExport = !loading && data?.tab === tab;

  const n = (value: string | number | null | undefined, digits = 1) => value == null || value === "" ? "—" : Number(value).toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pct = (value: string | number | null | undefined) => value == null ? "—" : `${n(value)}%`;

  useEffect(() => {
    const controller = new AbortController();
    cattleService.farms(controller.signal).then(rows => { if (!controller.signal.aborted) setFarms(rows); }).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { tab, farm, period, search, page, filter, order, language } = query;
    const timer = window.setTimeout(() => {
      setError("");
      service.get(tab, { farm: farm || undefined, period, ...(tab === "vacas" || tab === "rebanho" ? { search, page } : {}), ...(tab === "vacas" ? { filter, order } : {}) }, controller.signal)
        .then(result => { if (!controller.signal.aborted) setData(result); })
        .catch(err => { if (!controller.signal.aborted) { setData(null); setError(cattleError(err, language)); } })
        .finally(() => { if (!controller.signal.aborted) setSettledQuery(query); });
    }, tab === "vacas" || tab === "rebanho" ? 250 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query]);

  const header = data?.header;
  const farmName = farm ? farms.find(row => row.id === farm)?.name ?? "" : t("dairy.home.allFarms");

  async function exportPdf() {
    const report = body.current;
    if (!report || !canExport || exporting) return;
    // Read the visible report before awaiting imports so later filter changes cannot alter the file.
    const tiles = Array.from(report.querySelectorAll<HTMLElement>("[data-tile]"), node => node.innerText.replace(/\n+/g, " · "));
    const readRows = (rows: HTMLCollectionOf<HTMLTableRowElement>) =>
      Array.from(rows, row => Array.from(row.cells, cell => cell.innerText.trim()));
    const tables = Array.from(report.querySelectorAll("table"), table => ({
      head: table.tHead ? readRows(table.tHead.rows) : [],
      body: Array.from(table.tBodies).flatMap(section => readRows(section.rows)),
    }));
    setExporting(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF({ orientation: "landscape" });
      pdf.text(`${t("dairyReport.title")} · ${t(`dairyReport.tab.${tab}` as TranslationKey)}`, 14, 16);
      pdf.setFontSize(10);
      pdf.text(`${farmName} · ${t(`dairyReport.period.${period}` as TranslationKey)}`, 14, 23);
      let y = 30;
      for (const line of tiles) { pdf.text(line.slice(0, 150), 14, y); y += 6; }
      for (const table of tables) {
        autoTable(pdf, { ...table, startY: y + 4, styles: { fontSize: 8 } });
        y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
      }
      pdf.save(`relatorio-leiteira-${tab}.pdf`);
    } catch (err) { setError(cattleError(err, language)); }
    finally { setExporting(false); }
  }

  function exportExcel() {
    if (!body.current || !canExport) return;
    const quote = (text: string) => `"${text.replace(/"/g, '""').trim()}"`;
    const lines: string[] = [quote(`${t("dairyReport.title")} · ${t(`dairyReport.tab.${tab}` as TranslationKey)} · ${farmName}`)];
    for (const table of Array.from(body.current.querySelectorAll("table"))) {
      lines.push("");
      for (const row of Array.from(table.rows)) lines.push(Array.from(row.cells).map(cell => quote(cell.innerText.replace(/\n+/g, " "))).join(";"));
    }
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = `relatorio-leiteira-${tab}.csv`; link.click();
    URL.revokeObjectURL(link.href);
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.title}><span className={styles.icon}><BarChart3 size={21} /></span><div><h1>{t("dairyReport.title")}</h1><p>{t("dairyReport.subtitle")}</p></div></div>
      <div className={styles.actions}>
        <label className={styles.field}>{t("dairy.home.farm")}<select className="form-select" value={farm} onChange={event => { setFarm(event.target.value); setPage(1); }}><option value="">{t("dairy.home.allFarms")}</option>{farms.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canExport || exporting} onClick={() => void exportPdf()}><FileText size={15} />PDF</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!canExport} onClick={exportExcel}><FileSpreadsheet size={15} />{t("dairyReport.excel")}</button>
      </div>
    </header>

    <section className={styles.headStats} aria-label={t("dairyReport.title")}>
      {([["animals", header?.animals, PawPrint], ["lactating", header?.lactating, Milk], ["pregnant", header?.pregnant, HeartPulse], ["pregnancyRate", header ? pct(header.pregnancy_rate) : null, Target]] as const).map(([key, value, Icon]) =>
        <article key={key}><Icon size={18} aria-hidden /><div><strong>{value ?? "—"}</strong><span>{t(`dairyReport.head.${key}` as TranslationKey)}</span></div></article>)}
    </section>

    <nav className={styles.tabs} role="tablist" aria-label={t("dairyReport.title")}>
      {dairyReportTabs.map(key => { const Icon = tabIcons[key]; return <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setPage(1); setSearch(""); }}><Icon size={15} aria-hidden />{t(`dairyReport.tab.${key}` as TranslationKey)}</button>; })}
    </nav>

    <div className={styles.periodBar}>
      <span>{t("dairyReport.period")}</span>
      {periods.map(value => <button key={value} type="button" aria-pressed={period === value} onClick={() => { setPeriod(value); setPage(1); }}>{t(`dairyReport.period.${value}` as TranslationKey)}</button>)}
      <button type="button" className={`btn btn-outline-secondary btn-sm ${styles.exportPdf}`} disabled={!canExport || exporting} onClick={() => void exportPdf()}><FileText size={14} />{t("dairyReport.exportPdf")}</button>
    </div>

    {error && <div className="alert alert-danger" role="alert">{t("dairyReport.failed")} {error} <button type="button" className="btn btn-sm btn-outline-danger ms-2" onClick={() => setRevision(value => value + 1)}>{t("dairyReport.retry")}</button></div>}
    <div ref={body} className={styles.body} aria-busy={loading}>
      {loading && !data ? <p className={styles.muted} role="status">{t("workspace.loading")}</p> : data && data.tab === tab && <ReportContext.Provider value={{ t, language, period, farm, farmName, page, setPage, search, setSearch, filter, setFilter, order, setOrder, loading, reload: () => setRevision(value => value + 1) }}><TabContent tab={tab} report={data} /></ReportContext.Provider>}
    </div>
  </div>;
}

type Report = DairyReport;
type Ctx = {
  t: ReturnType<typeof useOrganizationLocale>["t"]; language: ReturnType<typeof useOrganizationLocale>["language"]; period: DairyReportPeriod; farm: string; farmName: string;
  page: number; setPage: Dispatch<SetStateAction<number>>; search: string; setSearch: (value: string) => void;
  filter: string; setFilter: (value: string) => void; order: string; setOrder: (value: string) => void; loading: boolean; reload: () => void;
};
const ReportContext = createContext<Ctx | null>(null);
function useReport() {
  const ctx = useContext(ReportContext);
  if (!ctx) throw new Error("ReportContext");
  const { t, language } = ctx;
  const n = (value: string | number | null | undefined, digits = 1) => value == null || value === "" ? "—" : Number(value).toLocaleString(language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const int = (value: string | number | null | undefined) => value == null ? "—" : Number(value).toLocaleString(language, { maximumFractionDigits: 0 });
  const money = (value: string | number | null | undefined, digits = 2) => value == null ? "—" : Number(value).toLocaleString(language, { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pct = (value: string | number | null | undefined) => value == null ? "—" : `${n(value)}%`;
  const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(language);
  const month = (value: string) => { const [year, m] = value.split("-"); return `${m}/${year.slice(2)}`; };
  const age = (value: { years: number; months: number } | null) => !value ? "—" : value.years && value.months ? t("dairyReport.age.ym", { years: value.years, months: value.months }) : value.years ? t("dairyReport.age.y", { years: value.years }) : t("dairyReport.age.m", { months: value.months });
  return { ...ctx, n, int, money, pct, day, month, age };
}
const monthlySeries = (report: Report, keys: ("inseminations" | "pregnancies" | "births")[]) => (report.monthly ?? []).map(row => ({ month: row.month, values: keys.map(key => row[key]) }));

function TabContent({ tab, report: data }: { tab: DairyReportTab; report: Report }) {
  switch (tab) {
    case "resumo": return <Resumo report={data} />;
    case "indicadores": return <Indicadores report={data} />;
    case "custo": return <Custo report={data} />;
    case "vacas": return <Vacas report={data} />;
    case "reproducao": return <Reproducao report={data} />;
    case "leite": return <Leite report={data} />;
    case "tanque": return <Tanque report={data} />;
    case "alimentacao": return <Alimentacao report={data} />;
    case "rebanho": return <Rebanho report={data} />;
    case "medicamentos": return <Medicamentos report={data} />;
  }
}

/* ---------- shared pieces ---------- */
function Tile({ icon: Icon, label, value, caption, tone = "green" }: { icon: typeof Milk; label: string; value: ReactNode; caption?: ReactNode; tone?: string }) {
  return <article className={styles.tile} data-tone={tone} data-tile><span aria-hidden><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{caption != null && <em>{caption}</em>}</div></article>;
}
function Panel({ icon: Icon, title, children, wide }: { icon: typeof Milk; title: string; children: ReactNode; wide?: boolean }) {
  return <section className={styles.panel} data-wide={wide}><h2><Icon size={16} aria-hidden />{title}</h2><div className={styles.panelBody}>{children}</div></section>;
}
function Table({ head, rows, numeric = [] }: { head: string[]; rows: ReactNode[][]; numeric?: number[] }) {
  const { t } = useReport();
  if (!rows.length) return <p className={styles.muted}>{t("dairyReport.noData")}</p>;
  return <div className={styles.tableWrap} tabIndex={0}><table className={styles.table}><thead><tr>{head.map((label, index) => <th key={index} data-num={numeric.includes(index)}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, index) => <td key={index} data-num={numeric.includes(index)}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
function HBars({ items, format }: { items: { label: string; value: number; tone?: string }[]; format?: (value: number) => string }) {
  const { t, int } = useReport();
  const show = format ?? int;
  if (!items.length || items.every(item => !item.value)) return <p className={styles.muted}>{t("dairyReport.noData")}</p>;
  const max = Math.max(...items.map(item => item.value), 1);
  return <ul className={styles.hbars}>{items.map(item => <li key={item.label} title={`${item.label}: ${show(item.value)}`}><div><span>{item.label}</span><b>{show(item.value)}</b></div><i><s data-tone={item.tone ?? "s1"} style={{ width: `${Math.max(item.value ? 2 : 0, item.value / max * 100)}%` }} /></i></li>)}</ul>;
}
function Donut({ items, total, label }: { items: { label: string; value: number }[]; total: number; label: string }) {
  const { pct } = useReport();
  const radius = 42, circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className={styles.donutWrap}>
    <svg viewBox="0 0 110 110" className={styles.donut} role="img" aria-label={`${label}: ${total}`}>
      <circle cx="55" cy="55" r={radius} className={styles.donutTrack} />
      {total > 0 && items.map((item, index) => {
        if (!item.value) return null;
        const length = item.value / total * circumference;
        const gap = items.filter(row => row.value).length > 1 ? 2 : 0;
        const segment = <circle key={item.label} cx="55" cy="55" r={radius} data-tone={SERIES[index % SERIES.length]} strokeDasharray={`${Math.max(0, length - gap)} ${circumference}`} strokeDashoffset={-offset} transform="rotate(-90 55 55)"><title>{`${item.label}: ${item.value} (${pct(item.value / total * 100)})`}</title></circle>;
        offset += length;
        return segment;
      })}
      <text x="55" y="53" textAnchor="middle" className={styles.donutTotal}>{total}</text>
      <text x="55" y="68" textAnchor="middle" className={styles.donutLabel}>{label}</text>
    </svg>
    <ul className={styles.legend}>{items.map((item, index) => <li key={item.label}><i data-tone={SERIES[index % SERIES.length]} aria-hidden /><span>{item.label}</span><b>{item.value}</b><small>({pct(total ? item.value / total * 100 : 0)})</small></li>)}</ul>
  </div>;
}
function Columns({ months, series }: { months: { month: string; values: number[] }[]; series: string[] }) {
  const { t, month } = useReport();
  const max = Math.max(1, ...months.flatMap(row => row.values));
  if (months.every(row => row.values.every(value => !value))) return <p className={styles.muted}>{t("dairyReport.noData")}</p>;
  return <div>
    <div className={styles.columns} role="img" aria-label={series.join(", ")}>
      {months.map(row => <div key={row.month} className={styles.columnGroup}>
        <div className={styles.columnBars}>{row.values.map((value, index) => <div key={index} className={styles.column} title={`${series[index]} · ${month(row.month)}: ${value}`}>
          <em>{value || ""}</em><b data-tone={SERIES[index]} style={{ height: `${value ? Math.max(4, value / max * 100) : 0}%` }} />
        </div>)}</div>
        <span>{month(row.month)}</span>
      </div>)}
    </div>
    <ul className={styles.seriesLegend}>{series.map((name, index) => <li key={name}><i data-tone={SERIES[index]} aria-hidden />{name}</li>)}</ul>
  </div>;
}
function StatusPill({ status }: { status: string }) {
  const { t } = useReport();
  return <span className={styles.pill} data-status={status}>{t(`dairyReport.status.${status}` as TranslationKey)}</span>;
}
function Pager({ count, next }: { count: number; next: boolean }) {
  const { t, language, page, setPage, loading } = useReport();
  if (page <= 1 && !next) return null;
  return <div className={styles.pager}><span>{t("dairyReport.cows.count", { count: count.toLocaleString(language) })}</span><button type="button" className="btn btn-outline-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>{t("dairyReport.previous")}</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={!next || loading} onClick={() => setPage(value => value + 1)}>{t("dairyReport.next")}</button></div>;
}
function Situation({ code }: { code: string }) {
  const { t } = useReport();
  return <span className={styles.situation} data-tone={situationTone(code as DairySituation)}>{situationLabel(code as DairySituation, t)}</span>;
}

/* ---------- tabs ---------- */
function Resumo({ report }: { report: DairyReport }) {
  const { t, n, int, money, pct } = useReport();
  const m = report.money!, r = report.reproduction!, comp = report.composition ?? [];
  const total = comp.reduce((sum, row) => sum + row.count, 0);
  const reproItems = [["inseminations", r.inseminations, "s1"], ["confirmed", r.confirmed, "s1"], ["empty", r.empty, "s5"], ["births", r.births, "s3"], ["losses", r.losses, "s5"], ["dryOffs", r.dry_offs, "s6"]] as const;
  return <>
    <div className={styles.tiles}>
      <Tile icon={PawPrint} label={t("dairyReport.k.animals")} value={int(report.header.animals)} caption={t("dairyReport.k.animalsCaption", { cows: report.herd?.cows ?? 0, heifers: report.herd?.heifers ?? 0 })} />
      <Tile icon={Target} label={t("dairyReport.k.pregnancy")} value={pct(report.header.pregnancy_rate)} caption={t("dairyReport.k.pregnancyCaption", { count: report.header.pregnant_cows })} tone="purple" />
      <Tile icon={Receipt} label={t("dairyReport.k.revenue")} value={money(m.revenue, 0)} caption={t("dairyReport.k.revenueCaption", { liters: n(m.sold_liters, 0) })} tone="blue" />
      <Tile icon={Wheat} label={t("dairyReport.k.feed")} value={money(m.feed_cost, 0)} caption={t("dairyReport.k.feedCaption", { kg: n(m.feed_kg, 0) })} tone="amber" />
      <Tile icon={HeartPulse} label={t("dairyReport.k.repro")} value={money(m.reproduction_cost, 0)} caption={t("dairyReport.k.reproCaption", { count: m.reproduction_entries })} tone="purple" />
      <Tile icon={TrendingUp} label={t("dairyReport.k.margin")} value={money(m.margin, 0)} caption={t("dairyReport.k.marginCaption")} tone={Number(m.margin) < 0 ? "red" : "green"} />
    </div>
    <div className={styles.grid}>
      <Panel icon={PawPrint} title={t("dairyReport.composition")}><Donut total={total} label={t("dairyReport.head.animals")} items={comp.map(row => ({ label: t(`dairyReport.comp.${row.key}` as TranslationKey), value: row.count }))} /></Panel>
      <Panel icon={ChartNoAxesColumn} title={t("dairyReport.monthly")}><Columns series={[t("dairyReport.series.inseminations"), t("dairyReport.series.births")]} months={monthlySeries(report, ["inseminations", "births"])} /></Panel>
      <Panel icon={HeartPulse} title={t("dairyReport.reproPeriod")}><HBars items={reproItems.map(([key, value, tone]) => ({ label: t(`dairyReport.rp.${key}` as TranslationKey), value, tone }))} /></Panel>
      <Panel icon={Coins} title={t("dairyReport.result")}>
        <ResultTable revenue={m.revenue} feed={m.feed_cost} repro={String(Number(m.reproduction_cost) + Number(m.medicine_cost))} margin={m.margin} />
        <p className={styles.note}>{t("dairyReport.result.note")}{m.missing_cost_count ? ` ${t("dairyReport.result.missing", { count: m.missing_cost_count })}` : ""}</p>
      </Panel>
    </div>
    <Panel icon={Bell} title={t("dairyReport.attention")} wide>
      {report.attention?.overdue ? <p className={styles.warning}>{t("dairyReport.attentionText", { count: report.attention.overdue })} <Link href={`${root}/reproducao`}>{t("dairyReport.openReproduction")}</Link></p> : <p className={styles.muted}>{t("dairyReport.attentionNone")}</p>}
    </Panel>
  </>;
}
function ResultTable({ revenue, feed, repro, margin }: { revenue: string; feed: string; repro: string; margin: string }) {
  const { t, money } = useReport();
  return <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("dairyReport.result.item")}</th><th data-num>{t("dairyReport.result.value")}</th></tr></thead><tbody>
    <tr><td>{t("dairyReport.result.revenue")}</td><td data-num>{money(revenue)}</td></tr>
    <tr><td>{t("dairyReport.result.feed")}</td><td data-num>{money(feed)}</td></tr>
    <tr><td>{t("dairyReport.result.repro")}</td><td data-num>{money(repro)}</td></tr>
    <tr className={styles.totalRow}><td>{t("dairyReport.result.margin")}</td><td data-num>{money(margin)}</td></tr>
  </tbody></table></div>;
}

function Indicadores({ report }: { report: DairyReport }) {
  const { t, n, int, money, pct, period } = useReport();
  const tiles = report.tiles ?? {};
  const value = (row: { value: string | null; unit: string; key: string }) => {
    if (row.value == null) return "—";
    if (row.unit === "%") return pct(row.value);
    if (row.unit === "R$") return money(row.value);
    if (row.unit === "days") return t("dairyReport.inDays", { count: int(row.value) });
    if (row.unit === "months") return `${n(row.value)} m`;
    if (row.unit === "L" || row.unit === "L/day") return `${n(row.value)} ${row.unit === "L" ? "L" : "L/dia"}`;
    if (["scc", "tbc"].includes(row.key)) return int(row.value);
    return n(row.value, Number(row.value) % 1 ? 1 : 0);
  };
  return <>
    <div className={styles.tiles}>
      <Tile icon={Target} label={t("dairyReport.t.pregnancy")} value={pct(tiles.pregnancy_rate)} caption={t("dairyReport.t.pregnancyCaption", { pregnant: tiles.pregnant ?? 0, cows: tiles.cows ?? 0 })} tone="purple" />
      <Tile icon={HeartPulse} label={t("dairyReport.t.conception")} value={pct(tiles.conception)} caption={t("dairyReport.t.conceptionCaption")} tone="purple" />
      <Tile icon={CalendarClock} label={t("dairyReport.t.dim")} value={tiles.average_dim == null ? "—" : t("dairyReport.inDays", { count: int(tiles.average_dim) })} caption={t("dairyReport.t.dimCaption")} tone="blue" />
      <Tile icon={Milk} label={t("dairyReport.t.milkPerCow")} value={tiles.milk_per_cow == null ? "—" : `${n(tiles.milk_per_cow)} L`} caption={t("dairyReport.t.milkPerCowCaption")} />
      <Tile icon={FlaskConical} label={t("dairyReport.t.scc")} value={tiles.scc == null ? "—" : int(tiles.scc)} caption={t("dairyReport.t.sccCaption")} tone="cyan" />
      <Tile icon={Activity} label={t("dairyReport.t.daysOpen")} value={tiles.days_open == null ? "—" : t("dairyReport.inDays", { count: int(tiles.days_open) })} caption={t("dairyReport.t.daysOpenCaption")} tone="amber" />
    </div>
    <Panel icon={ClipboardList} title={t("dairyReport.quick")} wide>
      {report.quick?.length ? <><p className={styles.muted}>{t("dairyReport.quickIntro")}</p><ul className={styles.quick}>{report.quick.map(row => <li key={row.key}><StatusPill status="attention" /> {t(`dairyReport.ind.${row.key}` as TranslationKey)}: <b>{value(row)}</b> ({t("dairyReport.col.target").toLowerCase()} {t(`dairyReport.ind.${row.key}.target` as TranslationKey)})</li>)}</ul></> : <p className={styles.muted}>{t("dairyReport.quickNone")}</p>}
      <p className={styles.note}>{t("dairyReport.quickNote", { period: t(`dairyReport.period.${period}` as TranslationKey) })}</p>
    </Panel>
    {(report.sections ?? []).map(section => <div key={section.key} className={styles.stack}>
      <Panel icon={section.key === "reproduction" ? HeartPulse : section.key === "production" ? Milk : section.key === "quality" ? FlaskConical : Coins} title={t(`dairyReport.section.${section.key}` as TranslationKey)} wide>
        <Table head={[t("dairyReport.col.indicator"), t("dairyReport.col.value"), t("dairyReport.col.target"), t("dairyReport.col.status"), t("dairyReport.col.meaning")]}
          rows={section.rows.map(row => [<b key="n">{t(`dairyReport.ind.${row.key}` as TranslationKey)}</b>, value(row), t(`dairyReport.ind.${row.key}.target` as TranslationKey), <StatusPill key="s" status={row.status} />, <span key="h" className={styles.help}>{t(`dairyReport.ind.${row.key}.help` as TranslationKey)}</span>])} />
      </Panel>
      {section.key === "reproduction" && <Panel icon={CalendarClock} title={t("dairyReport.phases")} wide>
        <Table numeric={[1, 2, 3]} head={[t("dairyReport.phase.col"), t("dairyReport.phase.cows"), t("dairyReport.phase.share"), t("dairyReport.phase.milk")]}
          rows={(report.lactation_phases ?? []).map(row => [t(`dairyReport.phase.${row.phase}` as TranslationKey), int(row.cows), pct(row.share), row.milk == null ? "—" : `${n(row.milk)} L`])} />
        <p className={styles.note}>{t("dairyReport.phase.over", { count: report.over_305 ?? 0 })} {t("dairyReport.phase.note")}</p>
      </Panel>}
    </div>)}
  </>;
}

function Custo({ report }: { report: DairyReport }) {
  const { t, language, n, money, farm, farmName, reload } = useReport();
  const [values, setValues] = useState<DairyMilkCosts>(() => (report.monthly_costs as DairyMilkCosts) ?? { labor: "0", energy: "0", veterinary: "0", maintenance: "0", other: "0" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const rows = (report.rows ?? []) as { key: string; value: string; per_liter: string | null }[];
  async function save() {
    setSaving(true); setSaved("");
    try { await service.saveCosts({ ...values, farm: farm || null }); setSaved(t("dairyReport.cost.saved")); reload(); }
    catch (err) { setSaved(cattleError(err, language)); }
    finally { setSaving(false); }
  }
  return <>
    <Panel icon={Coins} title={t("dairyReport.cost.other")} wide>
      <p className={styles.muted}>{t("dairyReport.cost.otherHelp")} <b>{t("dairyReport.cost.scope", { farm: farmName })}</b></p>
      <form className={styles.costForm} onSubmit={event => { event.preventDefault(); void save(); }}>
        {costFields.map(key => <label key={key} className={styles.field}>{t(costLabels[key])}<div className={styles.money}><span>R$</span><input className="form-control" inputMode="decimal" value={values[key].replace(".", ",")} onChange={event => { const text = event.target.value.replace(",", "."); if (/^\d{0,10}(\.\d{0,2})?$/.test(text)) setValues(current => ({ ...current, [key]: text || "0" })); }} /></div></label>)}
        <button className="btn btn-success" disabled={saving}>{saving ? t("workspace.loading") : t("dairyReport.cost.save")}</button>
        {saved && <span role="status" className={styles.muted}>{saved}</span>}
      </form>
    </Panel>
    <div className={styles.tiles}>
      <Tile icon={Coins} label={t("dairyReport.cost.liter")} value={money(report.cost_per_liter)} caption={t("dairyReport.cost.literCaption")} tone="amber" />
      <Tile icon={Receipt} label={t("dairyReport.cost.price")} value={money(report.price)} caption={t("dairyReport.cost.priceCaption")} tone="blue" />
      <Tile icon={TrendingUp} label={t("dairyReport.cost.profit")} value={money(report.profit_per_liter)} tone={report.profit_per_liter != null && Number(report.profit_per_liter) < 0 ? "red" : "green"} />
      <Tile icon={Scale} label={t("dairyReport.cost.kg")} value={money(report.cost_per_kg)} caption={t("dairyReport.cost.kgCaption")} tone="cyan" />
    </div>
    {!report.can_calculate && <p className={styles.warning}>{t("dairyReport.cost.cannot")}</p>}
    <Panel icon={ClipboardList} title={t("dairyReport.cost.where")} wide>
      <Table numeric={[1, 2]} head={[t("dairyReport.result.item"), t("dairyReport.cost.col.period"), t("dairyReport.cost.col.liter")]}
        rows={rows.map(row => [row.key === "total" ? <b key="t">{t("dairyReport.cost.row.total")}</b> : t(`dairyReport.cost.row.${row.key}` as TranslationKey), money(row.value), money(row.per_liter)])} />
      <p className={styles.note}>{t("dairyReport.cost.note", { liters: n(report.liters, 0), days: report.period_days ?? 0 })}</p>
    </Panel>
  </>;
}

function Vacas({ report }: { report: DairyReport }) {
  const { t, n, int, day, age, setPage, search, setSearch, filter, setFilter, order, setOrder } = useReport();
  const tiles = report.tiles ?? {};
  const rows = (report.results ?? []) as DairyCowRow[];
  return <>
    <div className={styles.tiles}>
      <Tile icon={PawPrint} label={t("dairyReport.cows.tile")} value={int(tiles.cows)} caption={t("dairyReport.cows.tileCaption", { lactating: tiles.lactating ?? 0, dry: tiles.dry ?? 0 })} />
      <Tile icon={Beef} label={t("dairyReport.cows.calvings")} value={n(tiles.calvings_per_cow)} caption={t("dairyReport.cows.calvingsCaption")} tone="purple" />
      <Tile icon={CalendarClock} label={t("dairyReport.t.dim")} value={tiles.average_dim == null ? "—" : t("dairyReport.inDays", { count: int(tiles.average_dim) })} caption={t("dairyReport.t.dimCaption")} tone="blue" />
      <Tile icon={Milk} label={t("dairyReport.cows.milk")} value={tiles.milk_today == null ? "—" : `${n(tiles.milk_today)} L`} caption={t("dairyReport.cows.milkCaption")} tone="cyan" />
      <Tile icon={Activity} label={t("dairyReport.t.daysOpen")} value={tiles.open_days == null ? "—" : t("dairyReport.inDays", { count: int(tiles.open_days) })} caption={t("dairyReport.cows.openCaption")} tone="amber" />
    </div>
    <Panel icon={Sheet} title={t("dairyReport.cows.report")} wide>
      <div className={styles.listTools}>
        <label className={styles.field}>{t("dairyReport.cows.search")}<span className={styles.searchBox}><Search size={15} aria-hidden /><input className="form-control" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></span></label>
        <label className={styles.field}>{t("dairyReport.cows.order")}<select className="form-select" value={order} onChange={event => { setOrder(event.target.value); setPage(1); }}>{["name", "identifier", "dim", "milk", "open_days", "calvings"].map(key => <option key={key} value={key}>{t(`dairyReport.order.${key}` as TranslationKey)}</option>)}</select></label>
      </div>
      <div className={styles.chips}>{["all", "lactating", "pregnant", "open", "inseminated", "dry", "heifers"].map(key => <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }}>{t(`dairyReport.filter.${key}` as TranslationKey)}</button>)}<span>{t("dairyReport.cows.count", { count: report.count ?? 0 })}</span></div>
      <Table numeric={[4, 5, 6, 7, 8]} head={[t("dairyReport.col.cow"), t("dairyReport.col.situation"), t("dairyReport.col.age"), t("dairyReport.col.onFarm"), t("dairyReport.col.calvings"), t("dairyReport.col.dim"), t("dairyReport.col.milkToday"), t("dairyReport.col.openDays"), t("dairyReport.col.ai")]}
        rows={rows.map(row => [<div key="c" className={styles.cow}><b>{row.name || row.identifier}</b>{row.name && <small>{row.identifier}</small>}</div>,
          <div key="s"><Situation code={row.situation} />{row.expected_birth && <small className={styles.sub}>{t("dairyReport.cows.expected", { date: day(row.expected_birth) })}</small>}</div>,
          age(row.age), age(row.on_farm), row.category === "Novilha" ? "—" : int(row.calvings), row.dim == null ? "—" : int(row.dim), row.milk_today == null ? "—" : `${n(row.milk_today)} L`,
          row.open_days == null ? "—" : int(row.open_days), row.inseminations == null ? "—" : int(row.inseminations)])} />
      <Pager count={report.count ?? 0} next={!!report.next} />
    </Panel>
  </>;
}

function Reproducao({ report }: { report: DairyReport }) {
  const { t, n, int, money, pct, day } = useReport();
  const tiles = report.tiles ?? {}, progress = report.progress ?? {};
  return <>
    <div className={styles.tiles}>
      <Tile icon={Target} label={t("dairyReport.k.pregnancy")} value={pct(tiles.pregnancy_rate)} caption={t("dairyReport.t.pregnancyCaption", { pregnant: tiles.pregnant ?? 0, cows: tiles.cows ?? 0 })} tone="purple" />
      <Tile icon={HeartPulse} label={t("dairyReport.ind.conception")} value={pct(tiles.conception)} caption={t("dairyReport.r.conceptionCaption", { confirmed: tiles.confirmed ?? 0, empty: tiles.empty ?? 0 })} tone="purple" />
      <Tile icon={Droplets} label={t("dairyReport.r.services")} value={n(tiles.services_per_pregnancy)} caption={t("dairyReport.r.servicesCaption", { count: tiles.inseminations ?? 0 })} tone="blue" />
      <Tile icon={Activity} label={t("dairyReport.t.daysOpen")} value={tiles.days_open == null ? "—" : t("dairyReport.inDays", { count: int(tiles.days_open) })} caption={t("dairyReport.r.daysOpenCaption")} tone="amber" />
      <Tile icon={Beef} label={t("dairyReport.rp.births")} value={int(tiles.births)} caption={t("dairyReport.r.birthsCaption")} />
      <Tile icon={Bell} label={t("dairyReport.rp.losses")} value={int(tiles.losses)} caption={t("dairyReport.r.lossesCaption", { share: pct(tiles.losses_share ?? 0) })} tone="red" />
    </div>
    <div className={styles.grid}>
      <Panel icon={Users} title={t("dairyReport.progress")}><HBars items={(["open", "protocol", "heat", "awaiting", "pregnant"] as const).map((key, index) => ({ label: t(`dairyReport.progress.${key}` as TranslationKey), value: progress[key === "awaiting" ? "awaiting_exam" : key] ?? 0, tone: SERIES[[4, 1, 2, 3, 0][index]] }))} /></Panel>
      <Panel icon={ChartNoAxesColumn} title={t("dairyReport.monthly6")}><Columns series={[t("dairyReport.series.inseminations"), t("dairyReport.series.pregnancies"), t("dairyReport.series.births")]} months={monthlySeries(report, ["inseminations", "pregnancies", "births"])} /></Panel>
      <Panel icon={FlaskConical} title={t("dairyReport.sires")}><HBars items={(report.sires ?? []).map(row => ({ label: row.name || t("dairyReport.sires.unknown"), value: row.count }))} format={value => t("dairyReport.sires.count", { count: value })} /></Panel>
      <Panel icon={Coins} title={t("dairyReport.procedures")}><Table numeric={[1, 2]} head={[t("dairyReport.col.procedure"), t("dairyReport.col.count"), t("dairyReport.result.value")]} rows={(report.procedures ?? []).map(row => [row.name, int(row.count), money(row.value ?? 0)])} /></Panel>
    </div>
    <Panel icon={CalendarClock} title={t("dairyReport.expected")} wide>
      <Table numeric={[2]} head={[t("dairyReport.col.cow"), t("dairyReport.col.expected"), t("dairyReport.col.in")]} rows={(report.expected_births ?? []).map(row => [<div key="c" className={styles.cow}><b>{row.name || row.identifier}</b>{row.name && <small>{row.identifier}</small>}</div>, day(row.date), t("dairyReport.inDays", { count: row.days })])} />
    </Panel>
  </>;
}

function Leite({ report }: { report: DairyReport }) {
  const { t, n, day } = useReport();
  const tiles = report.tiles ?? {}, rec = report.reconciliation ?? {};
  const rows = (report.rows ?? []) as DairyMilkRow[];
  const evening = !!report.has_evening;
  return <>
    <div className={styles.tiles}>
      <Tile icon={Milk} label={t("dairyReport.m.produced")} value={`${n(tiles.produced)} L`} caption={report.day ? t("dairyReport.m.producedCaption", { date: day(report.day) }) : undefined} />
      <Tile icon={Droplets} label={t("dairyReport.m.discarded")} value={`${n(tiles.discarded)} L`} caption={t("dairyReport.m.discardedCaption")} tone="red" />
      <Tile icon={Users} label={t("dairyReport.m.milked")} value={`${tiles.milked ?? 0} / ${tiles.lactating ?? 0}`} tone="blue" />
      <Tile icon={Scale} label={t("dairyReport.m.perCow")} value={tiles.per_cow == null ? "—" : `${n(tiles.per_cow)} L`} tone="cyan" />
      <Tile icon={Truck} label={t("dairyReport.m.tank")} value={`${n(tiles.tank)} L`} caption={t("dairyReport.m.tankCaption", { share: tiles.tank_share ?? "0" })} tone="purple" />
    </div>
    <div className={styles.grid}>
      <Panel icon={TrendingUp} title={t("dairyReport.top")}><HBars items={(report.top ?? []).map(row => ({ label: row.name ? `${row.name} · ${row.identifier}` : row.identifier, value: Number(row.total), tone: "s6" }))} format={value => `${n(value)} L`} /></Panel>
      <Panel icon={ClipboardList} title={t("dairyReport.reconciliation")}>
        <Table numeric={[1]} head={[t("dairyReport.col.step"), t("dairyReport.col.liters")]} rows={[
          [t("dairyReport.rec.produced"), n(rec.produced)], [t("dairyReport.rec.discarded"), n(rec.discarded)], [<b key="t">{t("dairyReport.rec.toTank")}</b>, <b key="v">{n(rec.to_tank)}</b>],
          [t("dairyReport.rec.sold"), n(rec.sold)], [<b key="s">{t("dairyReport.rec.stock")}</b>, <b key="w">{n(rec.stock)}</b>]]} />
      </Panel>
    </div>
    <Panel icon={Sheet} title={t("dairyReport.perCow")} wide>
      {rows.length ? <Table numeric={evening ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]} head={[t("dairyReport.col.cow"), t("dairyReport.col.morning"), t("dairyReport.col.afternoon"), ...(evening ? [t("dairyReport.col.evening")] : []), t("dairyReport.col.total"), t("dairyReport.col.discard")]}
        rows={rows.map(row => [<div key="c" className={styles.cow}><b>{row.name || row.identifier}</b>{row.name && <small>{row.identifier}</small>}</div>, n(row.morning), n(row.afternoon), ...(evening ? [n(row.evening)] : []), <b key="t">{n(row.total)}</b>, n(row.discarded)])} /> : <p className={styles.muted}>{t("dairyReport.emptyMilk")}</p>}
    </Panel>
  </>;
}

function Tanque({ report }: { report: DairyReport }) {
  const { t, n, int, money, pct, day } = useReport();
  const tiles = report.tiles ?? {};
  const antibiotic = (value: string) => t(({ not_tested: "workspace.notTested", negative: "workspace.negative", positive: "workspace.positive" } as Record<string, TranslationKey>)[value] ?? "workspace.notTested");
  return <>
    <div className={styles.tiles}>
      <Tile icon={Truck} label={t("dairyReport.tk.tank")} value={`${n(tiles.tank, 0)} L`} caption={tiles.temperature != null ? t("dairyReport.tk.tankCaption", { temp: n(tiles.temperature) }) : undefined} tone="cyan" />
      <Tile icon={Milk} label={t("dairyReport.tk.sold")} value={`${n(tiles.sold, 0)} L`} caption={t("dairyReport.tk.soldCaption", { count: tiles.deliveries ?? 0 })} tone="blue" />
      <Tile icon={Receipt} label={t("dairyReport.tk.revenue")} value={money(tiles.revenue, 0)} />
      <Tile icon={Coins} label={t("dairyReport.tk.price")} value={money(tiles.average_price)} tone="amber" />
      <Tile icon={Droplets} label={t("dairyReport.tk.discarded")} value={`${n(tiles.discarded, 0)} L`} tone="red" />
    </div>
    <div className={styles.grid}>
      <Panel icon={ChartNoAxesColumn} title={t("dairyReport.perDelivery")}><HBars items={(report.per_delivery ?? []).map(row => ({ label: day(row.date), value: Number(row.liters), tone: "s2" }))} format={value => `${n(value)} L`} /></Panel>
      <Panel icon={FlaskConical} title={t("dairyReport.quality")}>
        {(report.quality ?? []).length ? <Table numeric={[2, 3, 4, 5, 6]} head={[t("dairyReport.col.date"), t("dairyReport.col.tank"), t("dairyReport.col.scc"), t("dairyReport.col.tbc"), t("dairyReport.col.fat"), t("dairyReport.col.protein"), t("dairyReport.col.temperature"), t("dairyReport.col.antibiotics")]}
          rows={(report.quality ?? []).map(row => [day(row.date), row.tank, int(row.scc), int(row.tbc), row.fat == null ? "—" : pct(row.fat), row.protein == null ? "—" : pct(row.protein), row.temperature == null ? "—" : `${n(row.temperature)} °C`, antibiotic(row.antibiotics)])} /> : <p className={styles.muted}>{t("dairyReport.qualityEmpty")}</p>}
      </Panel>
    </div>
    <Panel icon={Truck} title={t("dairyReport.deliveries")} wide>
      <Table numeric={[2, 3, 4]} head={[t("dairyReport.col.date"), t("dairyReport.col.buyer"), t("dairyReport.col.liters"), t("dairyReport.col.price"), t("dairyReport.col.amount")]}
        rows={(report.deliveries ?? []).map(row => [day(row.date), row.buyer, n(row.liters), row.price == null ? "—" : n(row.price, 2), money(row.amount)])} />
    </Panel>
  </>;
}

function Alimentacao({ report }: { report: DairyReport }) {
  const { t, n, int, money } = useReport();
  const tiles = report.tiles ?? {};
  return <>
    <div className={styles.tiles}>
      <Tile icon={Wheat} label={t("dairyReport.f.kg")} value={`${n(tiles.kg, 0)} kg`} caption={t("dairyReport.f.kgCaption")} tone="amber" />
      <Tile icon={Coins} label={t("dairyReport.f.cost")} value={money(tiles.cost, 0)} />
      <Tile icon={Scale} label={t("dairyReport.f.perLiter")} value={money(tiles.cost_per_liter)} caption={t("dairyReport.f.perLiterCaption")} tone="blue" />
      <Tile icon={ClipboardList} label={t("dairyReport.f.entries")} value={int(tiles.entries)} tone="purple" />
    </div>
    <div className={styles.grid}>
      <Panel icon={Wheat} title={t("dairyReport.byFeedKg")}><HBars items={(report.by_feed ?? []).map(row => ({ label: row.name, value: Number(row.kg), tone: "s3" }))} format={value => `${n(value, 0)} kg`} /></Panel>
      <Panel icon={Coins} title={t("dairyReport.byFeedCost")}><HBars items={(report.by_feed ?? []).map(row => ({ label: row.name, value: Number(row.cost), tone: "s1" }))} format={value => money(value)} /></Panel>
    </div>
    <Panel icon={Users} title={t("dairyReport.whoAte")} wide>
      <Table head={[t("dairyReport.col.destination"), t("dairyReport.col.feeds")]} rows={(report.by_target ?? []).map(row => [<b key="t">{row.target}</b>, row.feeds.map(feed => `${feed.name}: ${n(feed.kg, 0)}`).join(" · ")])} />
    </Panel>
    <Panel icon={Bell} title={t("dairyReport.restock")} wide>
      {(report.restock ?? []).length ? <Table numeric={[1, 2]} head={[t("dairyReport.col.feed"), t("dairyReport.col.has"), t("dairyReport.col.min")]} rows={(report.restock ?? []).map(row => [row.name, <span key="s" className={styles.low}>{n(row.stock, 0)} {row.unit}</span>, `${n(row.minimum, 0)} ${row.unit}`])} /> : <p className={styles.muted}>{t("dairyReport.restockNone")}</p>}
    </Panel>
  </>;
}

function Rebanho({ report }: { report: DairyReport }) {
  const { t, n, int, setPage, search, setSearch } = useReport();
  const tiles = report.tiles ?? {};
  const breeds = report.by_breed ?? [];
  const rows = (report.results ?? []) as DairyAnimalRow[];
  return <>
    <div className={styles.tiles}>
      <Tile icon={PawPrint} label={t("dairyReport.cows.tile")} value={int(tiles.cows)} caption={t("dairyReport.cows.tileCaption", { lactating: tiles.lactating ?? 0, dry: tiles.dry ?? 0 })} />
      <Tile icon={PawPrint} label={t("dairyReport.h.heifers")} value={int(tiles.heifers)} tone="blue" />
      <Tile icon={PawPrint} label={t("dairyReport.h.calves")} value={int(tiles.calves)} tone="cyan" />
      <Tile icon={Beef} label={t("dairyReport.h.bulls")} value={int(tiles.bulls)} tone="amber" />
      <Tile icon={HeartPulse} label={t("dairyReport.h.pregnant")} value={int(tiles.pregnant)} caption={t("dairyReport.h.pregnantCaption", { share: n(tiles.pregnant_share ?? 0) })} tone="purple" />
    </div>
    <div className={styles.grid}>
      <Panel icon={Users} title={t("dairyReport.byBatch")}><HBars items={(report.by_batch ?? []).map(row => ({ label: row.name || t("dairyReport.noBatch"), value: row.count, tone: "s2" }))} /></Panel>
      <Panel icon={PawPrint} title={t("dairyReport.byBreed")}><Donut total={breeds.reduce((sum, row) => sum + row.count, 0)} label={t("dairyReport.head.animals")} items={breeds.slice(0, 6).map(row => ({ label: row.name || t("dairyReport.noBreed"), value: row.count }))} /></Panel>
    </div>
    <Panel icon={Sheet} title={t("dairyReport.allAnimals")} wide>
      <div className={styles.listTools}><label className={styles.field}>{t("dairyReport.cows.search")}<span className={styles.searchBox}><Search size={15} aria-hidden /><input className="form-control" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></span></label></div>
      <Table head={[t("dairyReport.col.type"), t("dairyReport.col.identifier"), t("dairyReport.col.name"), t("dairyReport.col.breed"), t("dairyReport.col.batch"), t("dairyReport.col.situation")]}
        rows={rows.map(row => [row.category, row.identifier, <b key="n">{row.name || "—"}</b>, row.breed || "—", row.batch || "—", <Situation key="s" code={row.situation} />])} />
      <Pager count={report.count ?? 0} next={!!report.next} />
    </Panel>
  </>;
}

function Medicamentos({ report }: { report: DairyReport }) {
  const { t, n, int, money, day } = useReport();
  const tiles = report.tiles ?? {}, result = report.result ?? {};
  return <>
    <div className={styles.tiles}>
      <Tile icon={Pill} label={t("dairyReport.md.items")} value={int(tiles.items)} caption={t("dairyReport.md.itemsCaption", { count: tiles.restock ?? 0 })} tone="purple" />
      <Tile icon={Coins} label={t("dairyReport.md.value")} value={money(tiles.stock_value, 0)} tone="blue" />
      <Tile icon={Receipt} label={t("dairyReport.md.spent")} value={money(tiles.spent, 0)} caption={t("dairyReport.md.spentCaption", { count: tiles.exits ?? 0 })} tone="red" />
      <Tile icon={Truck} label={t("dairyReport.md.purchases")} value={money(tiles.purchases, 0)} caption={t("dairyReport.md.purchasesCaption", { count: tiles.entries ?? 0 })} tone="amber" />
      <Tile icon={TrendingUp} label={t("dairyReport.k.margin")} value={money(tiles.margin, 0)} caption={t("dairyReport.k.marginCaption")} tone={Number(tiles.margin) < 0 ? "red" : "green"} />
    </div>
    <div className={styles.grid}>
      <Panel icon={Pill} title={t("dairyReport.byMedicine")}><HBars items={(report.by_medicine ?? []).map(row => ({ label: row.name, value: Number(row.value), tone: "s4" }))} format={value => money(value)} /></Panel>
      <Panel icon={HeartPulse} title={t("dairyReport.reproProcedures")}><Table numeric={[1, 2]} head={[t("dairyReport.col.procedure"), t("dairyReport.col.count"), t("dairyReport.result.value")]} rows={(report.procedures ?? []).map(row => [row.name, int(row.count), money(row.value ?? 0)])} /></Panel>
      <Panel icon={Coins} title={t("dairyReport.result")}><ResultTable revenue={result.revenue ?? "0"} feed={result.feed ?? "0"} repro={result.reproduction_medicines ?? "0"} margin={result.margin ?? "0"} /></Panel>
      <Panel icon={ClipboardList} title={t("dairyReport.stock")}>
        <Table numeric={[1, 2]} head={[t("dairyReport.col.medicine"), t("dairyReport.col.stock"), t("dairyReport.col.min"), t("dairyReport.col.situation")]}
          rows={(report.stock ?? []).map(row => [row.name, `${n(row.stock, 0)} ${row.unit}`, n(row.minimum, 0), <span key="s" className={styles.pill} data-status={row.low ? "attention" : "good"}>{t(row.low ? "dairyReport.stock.low" : "dairyReport.stock.ok")}</span>])} />
      </Panel>
    </div>
    <Panel icon={Truck} title={t("dairyReport.movements")} wide>
      <Table numeric={[3, 4]} head={[t("dairyReport.col.date"), t("dairyReport.col.medicine"), t("dairyReport.col.kind"), t("dairyReport.col.quantity"), t("dairyReport.result.value")]}
        rows={(report.movements ?? []).map(row => [day(row.date), row.item, t(`dairyReport.mv.${row.kind}` as TranslationKey), `${n(row.quantity, 0)} ${row.unit}`, money(row.value)])} />
    </Panel>
  </>;
}
