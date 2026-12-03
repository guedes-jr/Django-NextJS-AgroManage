"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useOrganizationLocale } from "@/lib/locale";
import { cattleError, cattleService, type DairyStockAlert, type Page } from "@/services/cattleService";
import styles from "./cattle.module.css";

export function DairyReproductionStockAlerts({ refresh, operations = false }: { refresh: number; operations?: boolean }) {
  const { language, t } = useOrganizationLocale();
  const [data, setData] = useState<Page<DairyStockAlert> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    cattleService.dairyStockAlerts(controller.signal, operations ? "dairy-operations" : "dairy-reproduction").then(result => {
      if (!controller.signal.aborted) { setData(result); setError(""); }
    }).catch(reason => {
      if (!controller.signal.aborted) { setData(null); setError(cattleError(reason, language)); }
    });
    return () => controller.abort();
  }, [language, refresh, operations]);

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  return <section className={styles.panel}>
    <h2 className="h6">{t("inventory.alerts.title")}{data ? ` (${number.format(data.count)})` : ""}</h2>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">{t("cattleReproduction.loading")}</p> :
      data.results.length ? <ul className="mb-2">{data.results.map(item => <li key={item.id}>
        {item.nome} · {number.format(Number(item.estoque_atual))} / {number.format(Number(item.estoque_minimo))} {item.unidade_display}
      </li>)}</ul> : <p className="small">{t("reproduction.noRecords")}</p>}
    <Link href={operations ? "/home/estoque/alertas" : "/home/estoque/resumo"}>{t("inventory.home.lowStock")}</Link>
  </section>;
}
