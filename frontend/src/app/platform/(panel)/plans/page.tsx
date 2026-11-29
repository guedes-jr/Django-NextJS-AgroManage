"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Layers, Settings } from "lucide-react";
import { platformService } from "@/services/platformApi";
import type { PlatformSubscriptionPage } from "@/types/platform";

const money = (value:string, currency:string) => Number(value).toLocaleString("pt-BR",{style:"currency",currency});
export default function PlatformSubscriptionsPage() {
  const [data,setData]=useState<PlatformSubscriptionPage|null>(null);
  const [search,setSearch]=useState("");
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState("");
  const [page,setPage]=useState(1);
  const [attempt,setAttempt]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  useEffect(()=>{let active=true;
    platformService.subscriptions({page,page_size:25,...(query?{search:query}:{}),...(status?{status}:{})})
      .then(result=>{if(active){setData(result);setError(false);}})
      .catch(()=>{if(active){setData(null);setError(true);}})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[page,query,status,attempt]);
  const submit=(event:FormEvent)=>{event.preventDefault();setLoading(true);setPage(1);setQuery(search.trim());setAttempt(value=>value+1);};
  return <div className="platform-management">
    <header className="platform-page-header"><div><div className="platform-label">Oferta comercial</div><h1>Assinaturas por segmento</h1><p>Consulte as assinaturas e gerencie os segmentos e descontos de cada organização.</p></div><div className="platform-actions"><Link className="btn btn-outline-success" href="/platform/segments"><Layers size={16}/> Catálogo e preços</Link></div></header>
    <div className="platform-card overflow-hidden">
      <form className="platform-filter-bar" onSubmit={submit} role="search"><input className="form-control platform-search" type="search" aria-label="Buscar organização" placeholder="Buscar organização ou documento" value={search} onChange={event=>setSearch(event.target.value)}/><select className="form-select" aria-label="Situação da assinatura" value={status} onChange={event=>{setLoading(true);setPage(1);setStatus(event.target.value);}}><option value="">Todas as situações</option><option value="trialing">Em teste</option><option value="active">Ativa</option><option value="past_due">Pagamento pendente</option><option value="suspended">Suspensa</option><option value="cancelled">Cancelada</option></select><button className="btn btn-dark">Pesquisar</button>{(query||status||search)&&<button type="button" className="btn btn-link" onClick={()=>{setSearch("");setQuery("");setStatus("");setPage(1);setLoading(true);setAttempt(value=>value+1);}}>Limpar</button>}</form>
      {error?<div className="alert alert-danger m-3" role="alert">Não foi possível carregar as assinaturas. <button className="btn btn-link" onClick={()=>{setLoading(true);setAttempt(value=>value+1);}}>Tentar novamente</button></div>:<div className="table-responsive"><table className="table platform-table mb-0"><thead><tr><th>Organização</th><th>Segmentos cobrados</th><th>Ciclo</th><th>Valor mensal</th><th>Situação</th><th><span className="visually-hidden">Gerenciar</span></th></tr></thead><tbody>{loading?<tr><td colSpan={6} role="status" className="text-center py-5">Carregando assinaturas…</td></tr>:data?.results.length?data.results.map(subscription=>{const lines=subscription.price?.lines??[];const hasQuote=lines.some(line=>line.on_request);const legacy=lines.some(line=>!line.segment_code);return <tr key={subscription.id}><td className="fw-semibold">{subscription.organization_name}</td><td>{lines.filter(line=>line.segment_code).map(line=><div key={line.segment_code}>{line.name} <small className="text-muted">· {line.tier_label}{line.on_request?" · Sob consulta":""}</small></div>)}{legacy&&<span className="text-muted small">Cobrança legada sem segmentos</span>}{!lines.length&&<span className="text-muted">Nenhum segmento ativo cobrado</span>}</td><td>{subscription.billing_cycle_display}</td><td className="tabular-nums">{subscription.price?money(subscription.price.total,subscription.price.currency):"—"}{hasQuote&&<div className="small text-muted">Valor parcial · há segmento sob consulta</div>}{Number(subscription.price?.discount_total??0)>0&&<div className="small text-muted">Descontos: {money(subscription.price.discount_total,subscription.price.currency)}</div>}</td><td><span className={`platform-pill ${subscription.status==="active"?"success":subscription.status==="cancelled"||subscription.status==="suspended"?"danger":"warning"}`}>{subscription.status_display}</span></td><td className="text-end"><Link className="platform-icon-action" href={`/platform/organizations/${subscription.organization}?tab=segments`} title="Gerenciar segmentos" aria-label={`Gerenciar segmentos de ${subscription.organization_name}`}><Settings size={17} aria-hidden="true"/></Link></td></tr>}):<tr><td colSpan={6} className="text-center text-muted py-5">Nenhuma assinatura encontrada.</td></tr>}</tbody></table></div>}
      {data&&!error&&<div className="platform-pagination"><span>{data.count} assinatura(s) · Página {page} de {data.total_pages||1}</span><div className="d-flex gap-2"><button className="btn btn-sm btn-outline-secondary" disabled={loading||!data.previous} onClick={()=>{setLoading(true);setPage(value=>value-1);}}>Anterior</button><button className="btn btn-sm btn-outline-secondary" disabled={loading||!data.next} onClick={()=>{setLoading(true);setPage(value=>value+1);}}>Próxima</button></div></div>}
    </div>
  </div>;
}
