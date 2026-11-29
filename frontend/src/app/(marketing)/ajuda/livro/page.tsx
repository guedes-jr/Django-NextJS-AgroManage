"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { publicWikiArticles, type PublicWikiArticle } from "@/services/wikiService";

function BookContent({name,bookId,legacy}:{name:string;bookId:string;legacy:boolean}) {
 const [items,setItems]=useState<PublicWikiArticle[]>([]);const [page,setPage]=useState(1);const [next,setNext]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState(false);const [attempt,setAttempt]=useState(0);
 useEffect(()=>{const controller=new AbortController();if(!name)return ()=>controller.abort();publicWikiArticles(page,"",controller.signal,name,bookId,legacy).then(data=>{setItems(data.results);setNext(!!data.next);setError(false);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[name,bookId,legacy,page,attempt]);
 const groups=Array.from(items.reduce((map,item)=>{const name=item.chapter_name||"";const group=map.get(name)||[];group.push(item);map.set(name,group);return map;},new Map<string,PublicWikiArticle[]>()));
 return <div className="wiki-page"><nav className="wiki-breadcrumb" aria-label="Você está em"><Link href="/ajuda">Documentação</Link><span aria-hidden="true">›</span><span>{name||"Assunto"}</span></nav><header className="wiki-article-head"><h1>{name||"Assunto não encontrado"}</h1><p className="wiki-article-summary">Artigos publicados neste assunto.</p></header><section className="wiki-section" aria-labelledby="book-articles"><h2 id="book-articles">Artigos deste assunto</h2>{!name?<p>Selecione um assunto na central de ajuda.</p>:loading?<p role="status">Carregando artigos…</p>:error?<p role="alert">Não foi possível carregar os artigos. <button onClick={()=>{setLoading(true);setAttempt(n=>n+1);}}>Tentar novamente</button></p>:items.length?<>{groups.map(([chapter,articles])=><section key={chapter} className="wiki-chapter-group"><h3>{chapter||"Artigos sem capítulo"}</h3><ul className="wiki-result-list">{articles.map(item=><li key={item.slug}><Link href={`/ajuda/artigos/${item.slug}`}><BookOpen size={17}/><span><strong>{item.title}</strong>{item.summary&&<em>{item.summary}</em>}</span></Link></li>)}</ul></section>)}<div className="wiki-pagination" aria-label="Paginação de artigos"><button disabled={page===1} onClick={()=>{setLoading(true);setPage(n=>n-1);}}>Anterior</button><span>Página {page}</span><button disabled={!next} onClick={()=>{setLoading(true);setPage(n=>n+1);}}>Próxima</button></div></>:<p>Nenhum artigo publicado neste assunto.</p>}</section></div>;
}

function BookLoader(){const params=useSearchParams();const name=params.get("nome")?.trim().slice(0,160)||"";const bookId=params.get("livro")?.trim()||"";const legacy=!bookId&&params.get("antigo")==="1";return <BookContent key={`${name}-${bookId}-${legacy}`} name={name} bookId={bookId} legacy={legacy}/>;}
export default function HelpBookPage(){return <Suspense fallback={<p role="status">Carregando assunto…</p>}><BookLoader/></Suspense>;}
