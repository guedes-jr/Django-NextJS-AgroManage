import apiClient from "./api";
import type { PaymentMethod } from "./onboarding";

export type PlanInvoice = {
  id: string; number: string; status: "open" | "paid" | "overdue" | "void" | "uncollectible";
  due_date: string; total: string; balance: string; overdue: boolean; notes: string;
  payment_url: string;
  paid_at?: string | null;
  payment_method?: PaymentMethod | null;
  card_payment_pending?: boolean;
  segment_change_status?: "pending" | "applied" | "review" | null;
};
/** Next cycle the customer can generate now (no open invoice) to pay in advance. */
export type AdvanceCycle = { total: string; period_start: string; period_end: string; unpriced: string[] };
/** Next cycle start and, with automatic invoicing on, the day its invoice is generated. */
export type NextCycle = { period_start: string; total: string; automatic: boolean; issue_date: string | null };
export type PlanInvoicesResponse = {
  subscription_status: string | null; results: PlanInvoice[];
  advance?: AdvanceCycle | null; next_cycle?: NextCycle | null; missing_document?: boolean;
};
export type InvoicePayment = {
  method: PaymentMethod; amount: string; number?: string; payment_url?: string; bank_slip_url?: string;
  digitable_line?: string; due_date?: string; pix_copy_paste?: string; pix_qr_image?: string; expires_at?: string;
};

/** Generate the next cycle invoice now (nothing is charged until a payment method is chosen). */
export async function generateAdvanceInvoice() {
  return (await apiClient.post<{ id: string; number: string; total: string; due_date: string }>("/organizations/me/invoices/advance/")).data;
}

export async function getPlanInvoices() {
  return (await apiClient.get<PlanInvoicesResponse>("/organizations/me/invoices/")).data;
}

export async function getInvoicePayment(invoiceId: string, method: PaymentMethod) {
  return (await apiClient.get<InvoicePayment>(`/organizations/me/invoices/${invoiceId}/payment/`, { params: { method } })).data;
}

export function safePaymentUrl(value?: string) {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
