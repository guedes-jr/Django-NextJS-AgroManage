import { redirect } from "next/navigation";
import { cattleHome, type CattleProduction } from "@/services/cattleNavigation";
import { CattleWorkspace, type CattleView } from "./CattleWorkspace";
import { CattleOperationsWorkspace } from "./CattleOperationsWorkspace";
import { DairyHome } from "./DairyHome";
import { MilkProduction } from "./MilkProduction";
import { DairyMilkWorkspace } from "./DairyMilkWorkspace";
import { DairyFeedingWorkspace } from "./DairyFeedingWorkspace";
import { DairyReports } from "./DairyReports";
import { DairySales } from "./DairySales";
import DailyFeedingPage from "./CattleDailyFeedingPage";
import FeedProductionPage from "./CattleFeedProductionPage";
import { FeedFormulaManagerDashboard } from "@/components/dashboard/FeedFormulaManagerDashboard";

type View = CattleView | "operations" | "daily-feeding" | "feed-production" | "formulas" | "animal-alias";
export function cattleSegmentPage(production: CattleProduction, view: View) {
  return async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = await searchParams;
    const tab = typeof params.tab === "string" ? params.tab : undefined;
    if (view === "animal-alias") {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (key === "production") continue;
        if (Array.isArray(value)) value.forEach(item => query.append(key, item));
        else if (value !== undefined) query.set(key, value);
      }
      redirect(`${cattleHome(production)}/cadastro${query.size ? `?${query}` : ""}`);
    }
    if (view === "overview" && production === "dairy") return <DairyHome />;
    if (view === "operations") {
      const run = production === "dairy" && tab === "protocols" && typeof params.run === "string" ? params.run : undefined;
      const trendDay = production === "dairy" && tab === "milk-trends" && typeof params.day === "string" ? params.day : undefined;
      const trendAnimal = trendDay && typeof params.animal === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.animal) ? params.animal : undefined;
      return <CattleOperationsWorkspace key={run ?? `${trendDay ?? ""}:${trendAnimal ?? ""}`} production={production} initialTab={tab} initialProtocolRun={run} initialTrendDay={trendDay} initialTrendAnimal={trendAnimal} />;
    }
    if (view === "daily-feeding") return production === "dairy" ? <DairyFeedingWorkspace /> : <DailyFeedingPage />;
    // Pecuária leiteira › Relatórios: the ten-tab report of the prototype.
    if (view === "reports" && production === "dairy") return <DairyReports />;
    // Pecuária leiteira › Vendas: sale of animals as in the prototype (lot sales stay in the beef workspace).
    if (view === "sales" && production === "dairy") return <DairySales />;
    if (view === "feed-production") return <FeedProductionPage />;
    if (view === "formulas") return <FeedFormulaManagerDashboard species="bovino" />;
    if (view === "milk") return production === "dairy"
      ? <DairyMilkWorkspace key={`${typeof params.date === "string" ? params.date : ""}:${params.pending === "1"}`} initialDate={typeof params.date === "string" ? params.date : undefined} initialPendingOnly={params.pending === "1"} />
      : <MilkProduction />;
    const selected = tab && ["dashboard", "heifers", "cows", "pregnant", "lactating", "dry", ...(production === "dairy" ? ["covered", "all", "calves", "launch", "herd"] : [])].includes(tab) ? tab : "dashboard";
    const phase = typeof params.phase === "string" ? params.phase : undefined;
    const record = view === "reproduction" && production === "dairy" && typeof params.record === "string"
      && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.record) ? params.record : undefined;
    const milkWithdrawal = production === "dairy" && view === "animals" && params.withdrawal === "milk";
    const search = milkWithdrawal && typeof params.search === "string" ? params.search.slice(0, 100) : "";
    const sanitaryAttention = production === "dairy" && view === "health" && params.agenda === "sanitary";
    return <CattleWorkspace key={record ?? (milkWithdrawal ? `dairy:milk:${search}` : sanitaryAttention ? "dairy:sanitary" : production)} view={view} production={production} initialDairyRecord={record} sanitaryAttention={sanitaryAttention}
      initialWithdrawal={milkWithdrawal ? "milk" : ""} initialSearch={search}
      initialMedication={view === "management" && params.launch === "medication"}
      dairyAnimals={view === "animals" && production === "dairy"}
      youngFemales={params.group === "young-females"} initialReproductionTab={selected} initialReproductionPhase={phase} />;
  };
}
