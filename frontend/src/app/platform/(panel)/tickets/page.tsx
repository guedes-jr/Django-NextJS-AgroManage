"use client";
import { useEffect, useState } from "react";
import { SupportTicketList } from "@/components/support/SupportTicketList";
import { platformService } from "@/services/platformApi";
import { teamTickets, ticketStatuses } from "@/services/ticketService";
import type { OrganizationSupportMetrics } from "@/types/platform";

export default function TicketQueuePage() {
  const [tab,setTab]=useState<"dashboard"|"table">("dashboard");
  const [metrics,setMetrics]=useState<OrganizationSupportMetrics|null>(null);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;
    Promise.all([platformService.dashboard(),...Object.keys(ticketStatuses).map(status=>teamTickets.list({status,page_size:1}))])
      .then(([dashboard,...pages])=>{if(active){setMetrics(dashboard.support);setCounts(Object.fromEntries(Object.keys(ticketStatuses).map((status,i)=>[status,pages[i]?.count??0])));}})
      .catch(()=>{if(active){setMetrics(null);setError(true);}}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[attempt]);
  const refresh=()=>{setLoading(true);setError(false);setAttempt(v=>v+1);};
  const cards=metrics?[["Total de chamados",metrics.total],["Chamados ativos",metrics.active],["Aguardando equipe",metrics.awaiting_team],["Aguardando cliente",metrics.waiting_customer],["Sem responsável (ativos)",metrics.unassigned],["Urgentes (ativos)",metrics.urgent],["Sem primeira resposta (ativos)",metrics.without_first_response]] as const:[];
  return <main><header className="platform-page-header"><div><div className="platform-label">Clientes e atendimento</div><h1>Chamados</h1><p>Acompanhe a operação e encontre atendimentos.</p></div></header>
    <div className="d-flex flex-wrap gap-2 mb-3" aria-label="Visualização de chamados"><button className={`btn ${tab==="dashboard"?"btn-success":"btn-outline-secondary"}`} aria-pressed={tab==="dashboard"} onClick={()=>setTab("dashboard")}>Dashboard</button><button className={`btn ${tab==="table"?"btn-success":"btn-outline-secondary"}`} aria-pressed={tab==="table"} onClick={()=>setTab("table")}>Tabela de chamados</button></div>
    {tab==="table"?<div className="platform-card p-3"><SupportTicketList platform/></div>:<>
      <div className="d-flex justify-content-end mb-3"><button className="btn btn-outline-secondary" disabled={loading} onClick={refresh}>Atualizar</button></div>
      {loading?<p role="status">Carregando indicadores…</p>:error?<div className="alert alert-danger" role="alert">Não foi possível carregar os indicadores. <button className="btn btn-link" onClick={refresh}>Tentar novamente</button></div>:!metrics?<div className="alert alert-info">Seu perfil não tem acesso aos indicadores de chamados.</div>:<>
        <div className="row g-3 mb-3">{cards.map(([label,value])=><div className="col-6 col-md-4 col-xl-3" key={label}><div className="platform-card p-3 h-100"><div className="platform-label">{label}</div><strong className="fs-3">{value}</strong></div></div>)}</div>
        <section className="platform-card p-3"><h2 className="h5 fw-bold">Distribuição por situação</h2><p className="small text-muted">Todos os chamados, inclusive encerrados.</p>{Object.entries(ticketStatuses).map(([status,label])=><div className="d-flex align-items-center gap-2 py-2" key={status}><span style={{width:150}}>{label}</span><div className="progress flex-grow-1" role="progressbar" aria-label={label} aria-valuenow={counts[status]??0} aria-valuemin={0} aria-valuemax={Math.max(metrics.total,1)}><div className="progress-bar bg-success" style={{width:`${(counts[status]??0)/Math.max(metrics.total,1)*100}%`}}/></div><strong>{counts[status]??0}</strong></div>)}</section>
      </>}
    </>}
  </main>;
}
