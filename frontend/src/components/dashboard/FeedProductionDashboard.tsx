"use client";
import { ownerSegment } from "@/lib/segments";
import { useCattleSegment } from "@/components/cattle/CattleSegmentContext";
import { cattleHref, cattleHome } from "@/services/cattleNavigation";

import Link from "next/link";
import { isAxiosError } from "axios";
import { useEffect, useMemo, useState } from "react";
import { Boxes, CalendarDays, Check, ChevronRight, CircleCheck, CircleDollarSign, Factory, FlaskConical, PackageOpen, Play, Scale } from "lucide-react";
import { apiClient } from "@/services/api";
import { useOrganizationLocale } from "@/lib/locale";
import styles from "./feed-production.module.css";

type Ingredient={id:number;item:number;item_nome:string;percentual:string;estoque_atual:string;custo_medio:string};
type Formula={id:number;nome:string;descricao:string;item_final:number|null;item_final_nome:string|null;item_final_estoque?:string|null;proteina?:string|null;ativa:boolean;ingredientes:Ingredient[]};
type Production={id:number;formula:string;data_producao:string;formula_nome:string;quantidade_teorica:string;quantidade_real:string;custo_total:string;responsavel_nome:string;status:string};

export function FeedProductionDashboard({species,showHeader=true}:{species?:string;showHeader?:boolean}={}){
 const {language,t}=useOrganizationLocale();
 const[formulas,setFormulas]=useState<Formula[]>([]),[productions,setProductions]=useState<Production[]>([]),[formulaId,setFormulaId]=useState(""),[quantityText,setQuantityText]=useState(""),[date,setDate]=useState(new Date().toISOString().slice(0,10)),[producing,setProducing]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState("");
 const [success,setSuccess]=useState(false);
 const [editing,setEditing]=useState<number>();
 const [cancelling,setCancelling]=useState<number>();
 const [correction,setCorrection]=useState({date:"",quantity:"",error:""});
 const quantity=Number(quantityText.replace(",","."))||0;
 const money=(value:number)=>value.toLocaleString(language,{style:"currency",currency:"BRL"});
 const number=(value:number,digits=2)=>value.toLocaleString(language,{minimumFractionDigits:digits,maximumFractionDigits:digits});
 const speciesLabel:Record<string,string>={suino:t("inventory.feed.swine"),ave:t("inventory.feed.birds"),bovino:t("inventory.feed.beef")};
 const segment=useCattleSegment();
 const rawFormulaPath=species==="bovino"?`${cattleHome(segment || "beef")}/racao/gerenciar-formulas`:species?`/home/seguimento/${species==="suino"?"suinos":"aves"}/racao/gerenciar-formulas`:"/home/estoque/producao-racao/gerenciar-formulas";
 const formulaPath=species==="bovino" && segment ? cattleHref(rawFormulaPath,segment) : rawFormulaPath;
 const owner=ownerSegment(species,segment);
 const load=async()=>{const suffix=owner?`?segmento=${owner}`:species?`?especie=${species}`:"";const[formulaResponse,productionResponse]=await Promise.all([apiClient.get(`/inventory/formulas/${suffix}`),apiClient.get(`/inventory/producoes/${suffix}`)]);const formulaList:Formula[]=formulaResponse.data.results||formulaResponse.data||[];const productionList:Production[]=productionResponse.data.results||productionResponse.data||[];setFormulas(formulaList);setProductions(productionList);
  // Keeps the current choice; otherwise starts on the formula used in the latest production.
  const lastUsed=String(productionList.find(item=>item.status!=="cancelada")?.formula??"");
  setFormulaId(current=>formulaList.some(item=>String(item.id)===current)?current:formulaList.some(item=>String(item.id)===lastUsed)?lastUsed:String(formulaList[0]?.id||""));};
 useEffect(()=>{setLoading(true);load().catch(()=>setMessage(t("inventory.feed.failed"))).finally(()=>setLoading(false));},[species,t]);
 const formula=useMemo(()=>formulas.find(item=>String(item.id)===formulaId),[formulas,formulaId]);
 const formulaLink=formulaId?`${formulaPath}${formulaPath.includes("?")?"&":"?"}formula=${formulaId}`:formulaPath;
 const summary=useMemo(()=>{const items=(formula?.ingredientes||[]).map(item=>{const percentage=Number(item.percentual),required=quantity*percentage/100,available=Number(item.estoque_atual),unitCost=Number(item.custo_medio),totalCost=required*unitCost;return{...item,percentage,required,available,unitCost,totalCost,enough:available>=required};});const totalCost=items.reduce((sum,item)=>sum+item.totalCost,0),totalAvailable=items.reduce((sum,item)=>sum+item.available,0);return{items,totalCost,totalAvailable,costKg:quantity>0?totalCost/quantity:0,enough:items.length>0&&items.every(item=>item.enough)};},[formula,quantity]);
 const produce=async()=>{if(!formula||quantity<=0||!summary.enough||producing)return;try{setProducing(true);setMessage("");await apiClient.post("/inventory/producoes/produzir/",{formula_id:formula.id,quantidade_teorica:quantity,quantidade_real:quantity,data_producao:date});setSuccess(true);setMessage(t("inventory.feed.producedDetail",{quantity:number(quantity,0),name:formula.nome,cost:money(summary.totalCost),costKg:money(summary.costKg)}));setQuantityText("");await load();}catch(error){setSuccess(false);setMessage(failure(error));}finally{setProducing(false);}};
 const missing=summary.items.filter(item=>!item.enough).length;
 const orderStatus=quantity<=0?t("inventory.feed.needQuantity"):missing?t("inventory.feed.missingCount",{count:missing.toLocaleString(language)}):t("inventory.feed.allAvailable");
 const formulaCostKg=(formula?.ingredientes||[]).reduce((sum,item)=>sum+Number(item.percentual)/100*Number(item.custo_medio),0);
 function openEdit(row:Production){
  setCancelling(undefined);setEditing(row.id);setMessage("");
  setCorrection({date:row.data_producao.slice(0,10),quantity:String(Number(row.quantidade_real)).replace(".",","),error:""});
 }
 function failure(error:unknown){
  const data=isAxiosError(error)?error.response?.data:undefined;
  const detail=data?.error?.detail??data?.detail??data?.error??data;
  const values=typeof detail==="object"&&detail?Object.values(detail).flat():[detail];
  return values.find((value):value is string=>typeof value==="string")??t("inventory.feed.registerFailed");
 }
 async function correct(row:Production, cancel=false){
  if(producing) return;
  const nextQuantity=Number(correction.quantity.replace(",","."))||0;
  if(!cancel&&nextQuantity<=0){setCorrection(current=>({...current,error:t("inventory.feed.emptyQuantity")}));return;}
  setProducing(true);setMessage("");
  try{
   await apiClient.post(`/inventory/producoes/${row.id}/${cancel?"cancel":"correct"}/`,cancel?{}:{formula:row.formula,date:correction.date||row.data_producao.slice(0,10),quantidade_teorica:nextQuantity,quantidade_real:nextQuantity});
   setEditing(undefined);setCancelling(undefined);setSuccess(true);setMessage(t(cancel?"inventory.feed.cancelledMessage":"inventory.feed.updatedMessage"));await load();
  }catch(error){
   if(cancel){setSuccess(false);setMessage(failure(error));setCancelling(undefined);}
   else setCorrection(current=>({...current,error:failure(error)}));
  }finally{setProducing(false);}
 }
 const disabled=producing||quantity<=0||!summary.enough;
 return <div className={styles.page}>
  {showHeader&&<header className={styles.header}><div><nav><Link href={species === "bovino" ? cattleHome(segment || "beef") : species === "ave" ? "/home/seguimento/aves" : species === "suino" ? "/home/seguimento/suinos" : "/home/estoque/resumo"}>{species === "bovino" ? (segment === "dairy" ? t("inventory.feed.dairy") : t("inventory.feed.beef")) : species === "ave" ? t("inventory.feed.birds") : species === "suino" ? t("inventory.feed.swine") : t("inventory.feed.inventory")}</Link><ChevronRight/> <strong>{t("inventory.feed.breadcrumb")}</strong></nav><h1>{t("inventory.feed.title")}</h1><p>{t("inventory.feed.description")}</p></div><Link href={formulaLink} className={styles.manage}><FlaskConical/>{t("inventory.feed.registerFormula")}</Link></header>}
  {message&&<div role="status" className={success?styles.success:styles.alert}>{success&&<CircleCheck aria-hidden/>}<span>{message}</span></div>}
  <div className={styles.layout}><main>
   <section className={styles.card}><SectionTitle number="1" title={t("inventory.feed.orderTitle")} text={t("inventory.feed.orderDescription")}/>
    <div className={styles.orderForm}>
     <label>{t("inventory.feed.choose")}<select disabled={loading} value={formulaId} onChange={event=>{setFormulaId(event.target.value);setMessage("");}}>{loading?<option>{t("inventory.feed.formulaLoading")}</option>:formulas.length?formulas.map(item=><option key={item.id} value={item.id}>{item.nome}</option>):<option value="">{t("inventory.feed.noFormula")}</option>}</select></label>
     <label>{t("inventory.feed.producedQuantity")}<input type="text" inputMode="decimal" placeholder={t("inventory.feed.quantityPlaceholder")} value={quantityText} onChange={event=>{setQuantityText(event.target.value);setMessage("");}}/></label>
     <label>{t("inventory.feed.productionDate")}<div className={styles.dateInput}><input type="date" value={date} onChange={event=>{setDate(event.target.value);setMessage("");}}/><CalendarDays/></div></label>
    </div>
    <div className={styles.orderActions}><button type="button" onClick={produce} disabled={disabled}><Play/>{producing?t("inventory.feed.producing"):t("inventory.feed.produce")}</button><span aria-live="polite">{orderStatus}</span></div>
   </section>
   <section className={styles.card}><SectionTitle number="2" title={t("inventory.feed.checklist")} text={t("inventory.feed.checklistDescription")}/><div className={styles.tableWrap}><table><thead><tr><th>{t("inventory.feed.ingredient")}</th><th>{t("inventory.feed.requiredQuantity")}</th><th>{t("inventory.feed.availableStock")}</th><th>{t("inventory.feed.costKg")}</th><th>{t("inventory.feed.totalCost")}</th><th>{t("inventory.feed.status")}</th></tr></thead><tbody>{summary.items.length?summary.items.map(item=><tr key={item.id}><td><b>{item.item_nome}</b><small>{t("inventory.feed.formulaPercent",{percent:number(item.percentage,item.percentage%1?2:1)})}</small></td><td>{number(item.required)} kg</td><td className={item.enough?styles.available:styles.missing}>{number(item.available)} kg</td><td>{money(item.unitCost)}</td><td>{money(item.totalCost)}</td><td><span data-ok={item.enough}>{item.enough?t("inventory.feed.available"):t("inventory.feed.insufficientStatus")}</span>{!item.enough&&<Link href="/home/estoque/movimentacoes" className={styles.entry}>{t("inventory.feed.stockEntry")}</Link>}</td></tr>):<tr><td colSpan={6} className={styles.empty}>{t("inventory.feed.selectFormula")}</td></tr>}</tbody></table></div><div className={styles.totals}><Metric icon={Scale} label={t("inventory.feed.requiredTotal")} value={`${number(quantity)} kg`} tone="blue"/><Metric icon={PackageOpen} label={t("inventory.feed.availableTotal")} value={`${number(summary.totalAvailable)} kg`} tone="green"/><Metric icon={CircleDollarSign} label={t("inventory.feed.expectedTotalCost")} value={money(summary.totalCost)} tone="orange"/><Metric icon={Factory} label={t("inventory.feed.averageCost")} value={money(summary.costKg)} tone="purple"/></div></section>
  </main><aside>
   <section className={styles.finalCard}><Factory/><div><h2>{t("inventory.feed.finish")}</h2><p>{t("inventory.feed.review")}</p></div><button type="button" onClick={produce} disabled={disabled}><Play/>{producing?t("inventory.feed.producing"):t("inventory.feed.produce")}</button></section>
   <section className={styles.info}><h2>{t("inventory.feed.information")}</h2><dl>
    <dt>{t("inventory.feed.feed")}</dt><dd>{formula?.nome||t("inventory.feed.noSelection")}</dd>
    <dt>{t("inventory.feed.formulaDescription")}</dt><dd>{formula?.descricao||t("inventory.feed.noDescription")}</dd>
    <dt>{t("inventory.feed.generatedProduct")}</dt><dd>{formula?.item_final_nome||t("inventory.feed.notInformed")}</dd>
    <dt>{t("inventory.feed.protein")}</dt><dd>{formula?.proteina!=null?`${number(Number(formula.proteina),1)}%`:"—"}</dd>
    <dt>{t("inventory.feed.costKg")}</dt><dd>{formula?money(formulaCostKg):"—"}</dd>
    <dt>{t("inventory.feed.readyStock")}</dt><dd>{formula?.item_final_estoque!=null?`${number(Number(formula.item_final_estoque),0)} kg`:"—"}</dd>
   </dl><Link href={formulaLink} className={styles.infoLink}><FlaskConical/>{t("inventory.feed.manageFormulasShort")}</Link></section>
   <section className={styles.tips}><h2>{t("inventory.feed.tips")}</h2>{[t("inventory.feed.tipStock"),t("inventory.feed.tipFormulas"),t("inventory.feed.tipCost")].map(text=><p key={text}><Check/>{text}</p>)}</section>
  </aside></div>
  <section className={styles.card}><div className={styles.historyTitle}><SectionTitle number="3" title={t("inventory.feed.productions")} text={t("inventory.feed.productionHistory")}/><span>{t("inventory.feed.records",{count:productions.length.toLocaleString(language)})}</span></div>
   {productions.length?<div className={styles.tableWrap}><table><thead><tr><th>{t("inventory.feed.date")}</th><th>{t("inventory.feed.feed")}</th><th>{t("inventory.feed.quantity")}</th><th>{t("inventory.feed.costKg")}</th><th>{t("inventory.feed.totalCost")}</th><th>{t("inventory.feed.user")}</th><th>{t("inventory.feed.status")}</th><th>{t("inventory.feed.actions")}</th></tr></thead><tbody>{productions.map(item=>{const produced=Number(item.quantidade_real),cost=Number(item.custo_total),done=item.status==="concluida";
    if(editing===item.id&&done)return <tr key={item.id} className={styles.editRow}><td><input type="date" value={correction.date} max={new Date().toISOString().slice(0,10)} onChange={e=>setCorrection({...correction,date:e.target.value,error:""})}/></td><td><b>{item.formula_nome}</b></td><td><span className={styles.qty}><input type="text" inputMode="decimal" value={correction.quantity} onChange={e=>setCorrection({...correction,quantity:e.target.value,error:""})}/> kg</span></td><td colSpan={5}><div className={styles.rowActions}>{correction.error?<em role="alert">{correction.error}</em>:<small>{t("inventory.feed.editHint")}</small>}<button type="button" className={styles.primaryBtn} disabled={producing} onClick={()=>void correct(item)}>{t("inventory.feed.save")}</button><button type="button" disabled={producing} onClick={()=>setEditing(undefined)}>{t("inventory.feed.back")}</button></div></td></tr>;
    return <tr key={item.id} className={done?undefined:styles.cancelled}><td>{new Date(item.data_producao).toLocaleDateString(language)}</td><td><b>{item.formula_nome}</b></td><td>{number(produced)} kg</td><td>{money(produced?cost/produced:0)}</td><td>{money(cost)}</td><td>{item.responsavel_nome||"-"}</td><td><span data-ok={done}>{done?t("inventory.feed.completed"):item.status==="cancelada"?t("inventory.feed.cancelledProduction"):item.status}</span></td><td>{done?<div className={styles.rowActions}>{cancelling===item.id?<><small>{t("inventory.feed.cancelAsk")}</small><button type="button" className={styles.dangerBtn} disabled={producing} onClick={()=>void correct(item,true)}>{t("inventory.feed.yes")}</button><button type="button" disabled={producing} onClick={()=>setCancelling(undefined)}>{t("inventory.feed.no")}</button></>:<><button type="button" disabled={producing} onClick={()=>openEdit(item)}>{t("inventory.feed.editProduction")}</button><button type="button" className={styles.dangerBtn} disabled={producing} onClick={()=>{setEditing(undefined);setCancelling(item.id);setMessage("");}}>{t("inventory.feed.cancelProduction")}</button></>}</div>:"—"}</td></tr>})}</tbody></table></div>:<p className={styles.emptyText}>{t("inventory.feed.noProductions")}</p>}
  </section>
 </div>;
}
function SectionTitle({number,title,text}:{number:string;title:string;text:string}){return <div className={styles.sectionTitle}><span>{number}.</span><div><h2>{title}</h2><p>{text}</p></div></div>}
function Metric({icon:Icon,label,value,tone}:{icon:typeof Boxes;label:string;value:string;tone:string}){return <article data-tone={tone}><Icon/><div><span>{label}</span><b>{value}</b></div></article>}
