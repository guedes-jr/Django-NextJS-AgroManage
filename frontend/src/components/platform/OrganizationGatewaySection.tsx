"use client";

import { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { platformService } from "@/services/platformApi";
import type { OrganizationPaymentGateway } from "@/types/platform";

const methodLabels: Record<string, string> = { pix: "Pix", boleto: "Boleto", credit_card: "Cartão de crédito" };

/** Gateway of this organization's next invoices; already issued invoices keep their gateway. */
export function OrganizationGatewaySection({ organizationId, canManage }: { organizationId: string; canManage: boolean }) {
  const [data, setData] = useState<OrganizationPaymentGateway | null>(null);
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  useEffect(() => {
    let active = true;
    platformService.organizationPaymentGateway(organizationId).then(next => { if (active) { setData(next); setValue(next.payment_gateway ?? ""); } }).catch(() => { if (active) setState("failed"); });
    return () => { active = false; };
  }, [organizationId]);
  const save = async () => {
    setState("saving");
    try { const next = await platformService.updateOrganizationPaymentGateway(organizationId, value || null); setData(next); setState("saved"); }
    catch { setState("failed"); }
  };
  if (!data) return state === "failed" ? <p className="small text-danger" role="alert">Não foi possível carregar o gateway.</p> : null;
  return <section className="platform-card p-3 mb-3" aria-label="Gateway de pagamento">
    <h2 className="h6 fw-bold d-flex gap-2 align-items-center"><CreditCard size={16} />Gateway de pagamento</h2>
    <p className="small text-muted mb-2">Modalidades disponíveis para o cliente: {data.payment_methods.map(method => methodLabels[method] ?? method).join(", ") || "nenhuma"}. Faturas já emitidas continuam no gateway em que foram criadas.</p>
    <div className="d-flex flex-wrap gap-2 align-items-end">
      <label className="flex-grow-1"><span className="small fw-semibold">Gateway das próximas faturas</span>
        <select className="form-select mt-1" disabled={!canManage || state === "saving"} value={value} onChange={event => { setValue(event.target.value); setState("idle"); }}>
          <option value="">Padrão da plataforma</option>
          {data.options.map(option => <option key={option.id} value={option.id}>{option.display_name}{option.is_default ? " (padrão)" : ""} — {option.methods.map(method => methodLabels[method] ?? method).join(", ") || "sem modalidades"}</option>)}
        </select>
      </label>
      {canManage && <button className="btn btn-success" disabled={state === "saving" || value === (data.payment_gateway ?? "")} onClick={() => void save()}>Salvar</button>}
    </div>
    {state === "saved" && <p className="small text-success mt-2 mb-0" role="status">Gateway atualizado.</p>}
    <InvoiceReminder organizationId={organizationId} canManage={canManage} initial={data} onSaved={setData} />
    {state === "failed" && <p className="small text-danger mt-2 mb-0" role="alert">Não foi possível salvar o gateway.</p>}
  </section>;
}

function InvoiceReminder({ organizationId, canManage, initial, onSaved }: { organizationId: string; canManage: boolean; initial: OrganizationPaymentGateway; onSaved: (data: OrganizationPaymentGateway) => void }) {
  const [enabled, setEnabled] = useState(initial.payment_reminder_enabled);
  const [days, setDays] = useState(String(initial.payment_reminder_days));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const valid = Number(days) >= 1 && Number(days) <= 30;
  const save = async () => {
    setState("saving");
    try { onSaved(await platformService.updateOrganizationInvoiceReminder(organizationId, enabled, Number(days))); setState("saved"); }
    catch { setState("failed"); }
  };
  return <div className="border-top mt-3 pt-3">
    <h3 className="h6 fw-bold mb-1">Aviso de cobrança por e-mail</h3>
    <p className="small text-muted mb-2">Enviado aos administradores antes do vencimento de faturas em aberto. Organizações isentas e faturas pagas não recebem o aviso.</p>
    <div className="d-flex flex-wrap gap-3 align-items-end">
      <label className="form-check mb-2"><input type="checkbox" className="form-check-input" disabled={!canManage} checked={enabled} onChange={event => { setEnabled(event.target.checked); setState("idle"); }} />Enviar aviso</label>
      <label><span className="small fw-semibold">Dias antes do vencimento</span><input type="number" min={1} max={30} className="form-control mt-1" style={{ maxWidth: 120 }} disabled={!canManage || !enabled} value={days} onChange={event => { setDays(event.target.value); setState("idle"); }} /></label>
      {canManage && <button className="btn btn-outline-secondary" disabled={state === "saving" || !valid || (enabled === initial.payment_reminder_enabled && Number(days) === initial.payment_reminder_days)} onClick={() => void save()}>Salvar aviso</button>}
    </div>
    {!valid && <p className="small text-danger mt-1 mb-0">Informe de 1 a 30 dias.</p>}
    {state === "saved" && <p className="small text-success mt-1 mb-0" role="status">Aviso atualizado.</p>}
    {state === "failed" && <p className="small text-danger mt-1 mb-0" role="alert">Não foi possível salvar o aviso.</p>}
  </div>;
}

