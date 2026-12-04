import { Leaf, Wifi } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import type { SavedCard } from "@/services/savedCards";

export function SavedCardPreview({ card, compact = false }: { card: SavedCard; compact?: boolean }) {
  const { t } = useOrganizationLocale();
  const mastercard = card.brand.toLowerCase().replace(/\s/g, "") === "mastercard";

  return <div className={`saved-card-preview card-dashboard-preview saved-card-visual${compact ? " saved-card-visual-compact" : ""}`}>
    <div className="card-registration-brand">
      <strong><Leaf size={19} aria-hidden="true"/> Fazenda Mais</strong>
      {card.is_default && <span className="saved-card-default">{t("cards.default")}</span>}
    </div>
    <div className="saved-card-contactless" aria-hidden="true"><span className="card-registration-chip"/><Wifi size={19}/></div>
    <div className="saved-card-visual-footer">
      <strong className="card-dashboard-number">
        <span aria-hidden="true">•••• •••• •••• </span>{card.last_four}
      </strong>
      {card.brand && <span className="saved-card-network" role={mastercard ? "img" : undefined} aria-label={mastercard ? card.brand : undefined}>
        {mastercard ? <span className="saved-card-mastercard" aria-hidden="true"/> : card.brand}
      </span>}
    </div>
  </div>;
}
