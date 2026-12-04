import { SavedCardsPage } from "@/components/billing/SavedCardsPage";

export default async function Page({ searchParams }: { searchParams: Promise<{ invoice?: string | string[] }> }) {
  const { invoice } = await searchParams;
  return <SavedCardsPage invoiceId={typeof invoice === "string" ? invoice : undefined}/>;
}
