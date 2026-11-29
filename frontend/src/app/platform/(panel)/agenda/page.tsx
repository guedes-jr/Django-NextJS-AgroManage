"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { platformService } from "@/services/platformApi";
import type { PlatformInvoice } from "@/types/platform";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const money = (n: number) => n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

export default function PlatformAgenda() {
  const [month,setMonth] = useState(() => { const d=new Date(); return new Date(d.getFullYear(),d.getMonth(),1); });
  const [rows,setRows] = useState<PlatformInvoice[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState(false);
  const [retry,setRetry] = useState(0);
  const [view,setView] = useState<"calendar"|"chart">("calendar");
  useEffect(() => {
    let active=true;
    const load=async()=>{ setLoading(true); setError(false); try {
      const all:PlatformInvoice[]=[]; let page=1; let next=true;
      while(next && active) { const result=await platformService.invoices({date_from:iso(month),date_to:iso(new Date(month.getFullYear(),month.getMonth()+1,0)),date_field:"due_date",ordering:"due_date",page,page_size:100}); all.push(...result.results); next=!!result.next; page++; }
      if(active) setRows(all);
    } catch { if(active) {setRows([]);setError(true);} } finally {if(active) setLoading(false);} };
    void load(); return ()=>{active=false;};
  },[month,retry]);
  const days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  const daily=Array.from({length:days},(_,i)=>rows.filter(row=>row.due_date===iso(new Date(month.getFullYear(),month.getMonth(),i+1))));
  const totals=daily.map(items=>items.reduce((sum,row)=>sum+(row.status==="void"?0:Number(row.amount_due)),0));
  const max=Math.max(1,...totals);
  return <div><header className="platform-page-header"><div><div className="platform-label">Gestão da plataforma</div><h1>Agenda</h1><p>Vencimentos e valores das faturas já geradas.</p></div><div className="platform-actions"><Link className="btn btn-outline-success" href="/platform/finance">Abrir financeiro</Link></div></header>
    <div className="platform-card p-3"><div className="d-flex flex-wrap align-items-center gap-2 mb-3"><button className="btn btn-outline-secondary" aria-label="Mês anterior" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}>‹</button><strong className="text-capitalize">{month.toLocaleDateString("pt-BR",{month:"long",year:"numeric"})}</strong><button className="btn btn-outline-secondary" aria-label="Próximo mês" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}>›</button><div className="ms-auto d-flex gap-2"><button className={`btn ${view==="calendar"?"btn-success":"btn-outline-secondary"}`} aria-pressed={view==="calendar"} onClick={()=>setView("calendar")}>Calendário</button><button className={`btn ${view==="chart"?"btn-success":"btn-outline-secondary"}`} aria-pressed={view==="chart"} onClick={()=>setView("chart")}>Gráfico</button></div></div>
    {loading?<p role="status">Carregando vencimentos…</p>:error?<p role="alert">Não foi possível carregar os vencimentos. <button className="btn btn-link" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></p>:<><p className="small text-muted">{rows.length} fatura(s) · Saldo a receber: {money(totals.reduce((a,b)=>a+b,0))}. Não inclui mensalidades ainda não geradas.</p>
    {view==="calendar"?<div className="platform-agenda-scroll"><div className="platform-agenda-grid">{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].map(day=><strong key={day} className="small text-muted">{day}</strong>)}{Array.from({length:(month.getDay()+6)%7},(_,i)=><div key={`blank-${i}`}/>)}{daily.map((items,i)=><section className="platform-agenda-day" key={i}><strong>{i+1}</strong>{items.slice(0,3).map(row=><Link key={row.id} href="/platform/finance" title={`${row.organization_name} · ${row.status_display}`}><span>{row.organization_name}</span><small>{money(Number(row.amount_due))}</small></Link>)}{items.length>3&&<small>+{items.length-3} fatura(s)</small>}</section>)}</div></div>:<div className="platform-agenda-chart" aria-label="Saldo por dia de vencimento">{totals.map((total,i)=><div key={i} className="platform-agenda-bar"><small>Dia {i+1}</small><div style={{width:`${total/max*100}%`}}/><span>{money(total)}</span></div>)}</div>}{!rows.length&&<p className="text-muted mt-3 mb-0">Nenhuma fatura encontrada neste mês.</p>}</>}
    </div></div>;
}
