import apiClient from "./api";

export const laborTypes = { daily: "Diária", monthly: "Mensal", hourly: "Por hora" };
export type LaborType = keyof typeof laborTypes;
export const laborSectors = ["Geral", "Maternidade", "Creche", "Crescimento", "Engorda", "Fábrica de ração", "Limpeza / Manutenção", "Reprodução"];
export type LaborDetails = { sector: string; worker: string; activity: string; type: LaborType; people: number; quantity: number; rate: number; observations: string };
export type LaborTransaction = { id: string; description: string; amount: string; due_date: string; notes: string; reference: string; animal_batch: string | null; status: string };

type Page<T> = { results: T[]; next: string | null };
async function allPages<T>(url: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = url;
  while (next) {
    const { data }: { data: Page<T> | T[] } = await apiClient.get(next);
    if (Array.isArray(data)) return [...items, ...data];
    items.push(...data.results);
    next = data.next;
  }
  return items;
}
export function calculateLaborTotal(type: LaborType, people: number, quantity: number, rate: number) {
  if (![people, quantity, rate].every(Number.isFinite) || !Number.isInteger(people) || people < 1 || quantity <= 0 || rate <= 0) return 0;
  return Math.round(people * (type === "monthly" ? 1 : quantity) * rate * 100) / 100;
}
export function readLaborDetails(notes: string): LaborDetails | null {
  try {
    const value = JSON.parse(notes);
    if (value.version === 1 && value.labor && value.labor.type in laborTypes) return value.labor;
  } catch { /* Existing entries have plain text notes. */ }
  return null;
}
export async function getSwineLaborHistory() {
  return (await allPages<LaborTransaction>("/finance/transactions/?page_size=100&type=expense"))
    .filter(item => item.reference?.startsWith("LABOR-SWINE-") && item.status !== "cancelled");
}
// randomUUID is unavailable on browsers serving the app over ordinary HTTP.
// This is only a financial reference, never an authentication token.
function createLaborReference() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return `LABOR-SWINE-${cryptoApi.randomUUID()}`;
  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    return `LABOR-SWINE-${Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")}`;
  }
  return `LABOR-SWINE-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function laborSaveError(error: unknown): string {
  if (typeof error !== "object" || error === null || !("response" in error)) {
    return "Não foi possível salvar o lançamento. Tente novamente.";
  }
  const response = error.response as { status?: number; data?: unknown } | undefined;
  if (response?.status === 403) return "Seu usuário não tem permissão para registrar esta despesa ou criar a categoria financeira. Solicite ao administrador.";
  if (response?.status === 400 && typeof response.data === "object" && response.data !== null) {
    const body = response.data as { error?: { detail?: unknown } };
    const detail = body.error?.detail;
    const fields = detail && typeof detail === "object" && !Array.isArray(detail) ? detail : response.data;
    const messages = Object.entries(fields).flatMap(([key, value]) => {
      const label = ({ amount: "Valor", description: "Atividade / funcionário", due_date: "Data", payment_date: "Data", category: "Categoria" } as Record<string, string>)[key];
      if (!label && key !== "detail" && key !== "non_field_errors") return [];
      const text = Array.isArray(value) ? value.filter(item => typeof item === "string").join(" ") : typeof value === "string" ? value : "";
      return text ? [`${label ? `${label}: ` : ""}${text}`] : [];
    });
    if (messages.length) return messages.join(" ");
  }
  return "Não foi possível salvar o lançamento. Tente novamente.";
}

/** Paid labor expense; the server builds it and a repeated key returns the same entry. */
export async function createSwineLabor(key: string, date: string, labor: LaborDetails) {
  const amount = calculateLaborTotal(labor.type, labor.people, labor.quantity, labor.rate);
  if (!amount || !laborSectors.includes(labor.sector)) throw new Error("Lançamento inválido");
  await apiClient.post("/finance/transactions/swine-labor/", { request_key: key, date, ...labor });
}

export async function editSwineLabor(id: string, key: string, date: string, labor: LaborDetails) {
  await apiClient.post(`/finance/transactions/${encodeURIComponent(id)}/swine-labor-edit/`, {
    request_key: key, date, ...labor,
  });
}

export async function cancelSwineLabor(id: string) {
  await apiClient.post(`/finance/transactions/${encodeURIComponent(id)}/swine-labor-cancel/`);
}

export function swineLaborEditKey() {
  const hex = createLaborReference().slice("LABOR-SWINE-".length).replaceAll("-", "");
  // Without Web Crypto (plain HTTP), fall back to Math.random: this is a replay key, not a secret.
  const digits = /^[0-9a-f]{32}$/i.test(hex) ? hex : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return [digits.slice(0, 8), digits.slice(8, 12), digits.slice(12, 16), digits.slice(16, 20), digits.slice(20)].join("-");
}
