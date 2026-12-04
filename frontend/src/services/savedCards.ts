import apiClient from "./api";

export type SavedCard = {
  id: string;
  last_four: string;
  brand: string;
  is_default: boolean;
  last_used_at: string | null;
};

export type CardRegistration = {
  name: string;
  number: string;
  expiry_month: string;
  expiry_year: string;
  cvv: string;
  document: string;
  email: string;
  postal_code: string;
  address_number: string;
  phone: string;
};

const cardsPath = "/organizations/me/subscription/cards/";

export async function getSavedCards() {
  return (await apiClient.get<{ available: boolean; cards: SavedCard[] }>(cardsPath)).data;
}

export async function registerSavedCard(input: CardRegistration) {
  return (await apiClient.post<SavedCard>(cardsPath, input)).data;
}

export async function makeDefaultCard(id: string) {
  return (await apiClient.put<SavedCard>(`${cardsPath}${id}/default/`)).data;
}

export async function removeSavedCard(id: string) {
  await apiClient.delete(`${cardsPath}${id}/`);
}

export async function payWithSavedCard(invoiceId: string, cardId: string, expectedAmount: string) {
  return (await apiClient.post<{ status: "paid" | "pending" }>(
    `/organizations/me/invoices/${invoiceId}/saved-card/`, { card_id: cardId, expected_amount: expectedAmount }, { timeout: 105000 },
  )).data;
}

export function cardLabel(card: SavedCard) {
  return [card.brand, `•••• ${card.last_four}`].filter(Boolean).join(" ");
}
