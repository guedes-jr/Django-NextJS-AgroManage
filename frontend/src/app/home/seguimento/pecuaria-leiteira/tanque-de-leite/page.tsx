import { MilkTankWorkspace } from "@/components/cattle/MilkTankWorkspace";

export default async function Page({ searchParams }: { searchParams: Promise<{ tank?: string | string[]; tab?: string | string[] }> }) {
  const { tank, tab } = await searchParams;
  const selected = typeof tank === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(tank) ? tank : undefined;
  // A link to a specific tank (capacity alerts, etc.) keeps opening the tank tools.
  const initialTab = tab === "quality" ? "quality" : tab === "movements" || (selected && !tab) ? "movements" : "deliveries";
  return <MilkTankWorkspace key={`${selected ?? "all"}:${initialTab}`} initialTank={selected} initialTab={initialTab} />;
}
