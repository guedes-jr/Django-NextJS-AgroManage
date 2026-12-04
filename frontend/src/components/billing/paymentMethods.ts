import { Barcode, CreditCard, QrCode } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import type { PaymentMethod } from "@/services/onboarding";

export function usePaymentMethods(enabled?: PaymentMethod[]) {
  const { t } = useOrganizationLocale();
  const methods = [
    { code: "pix", label: t("payment.pix"), action: t("payment.generatePix"), Icon: QrCode },
    { code: "boleto", label: t("payment.methodBoleto"), action: t("payment.boleto"), Icon: Barcode },
    { code: "credit_card", label: t("payment.card"), action: t("payment.card"), Icon: CreditCard },
  ] as const;
  return methods.filter(({ code }) => !enabled || enabled.includes(code));
}
