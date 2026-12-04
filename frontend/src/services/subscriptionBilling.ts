import apiClient from "./api";
import type { PaymentMethod } from "./onboarding";

export type PlanInvoice = {
  id: string; number: string; status: "open" | "paid" | "overdue" | "void" | "uncollectible";
  due_date: string; total: string; balance: string; overdue: boolean; notes: string;
  payment_url: string;
  paid_at?: string | null;
  payment_method?: PaymentMethod | null;
  card_payment_pending?: boolean;
};
export type PlanInvoicesResponse = { subscription_status: string | null; results: PlanInvoice[] };
export type InvoicePayment = {
  method: PaymentMethod; amount: string; payment_url?: string; bank_slip_url?: string;
  digitable_line?: string; due_date?: string; pix_copy_paste?: string; pix_qr_image?: string; expires_at?: string;
};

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
