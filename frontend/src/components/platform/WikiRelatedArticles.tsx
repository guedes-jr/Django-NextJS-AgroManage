"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { publicWikiRelated, type RelatedWikiArticle } from "@/services/wikiService";

export function WikiRelatedArticles({slug}:{slug:string}) {
 const [items,setItems]=useState<RelatedWikiArticle[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState(false);const [attempt,setAttempt]=useState(0);
 useEffect(()=>{const controller=new AbortController();publicWikiRelated(slug,controller.signal).then(data=>{setItems(data);setError(false);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[slug,attempt]);
 if(!loading&&!error&&!items.length)return null;
 return <section className="wiki-related" aria-labelledby="wiki-related-title"><h2 id="wiki-related-title">Artigos relacionados</h2>{loading?<p role="status">Carregando sugestões…</p>:error?<p role="alert">Não foi possível carregar as sugestões. <button type="button" onClick={()=>{setLoading(true);setAttempt(n=>n+1);}}>Tentar novamente</button></p>:<div className="wiki-cards">{items.map(item=><Link className="wiki-public-card" key={item.slug} href={`/ajuda/artigos/${item.slug}`}><div><h3>{item.title}</h3>{item.summary&&<p>{item.summary}</p>}</div></Link>)}</div>}</section>;
}
