"use client";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, BookOpen, Eye, FileText, HelpCircle, Search, TrendingUp, X } from "lucide-react";
import { publicWikiArticles, publicWikiBooks, publicWikiFaq, publicWikiPopular, type PopularWikiArticle, type PublicWikiArticle, type PublicWikiBook, type PublicWikiFaq } from "@/services/wikiService";
import { publicWikiBookHref } from "@/lib/wikiBookLink";
import { WikiBookIcon } from "@/components/wiki/wikiBookIcon";

function useLoad<T>(load:(signal:AbortSignal)=>Promise<T>,deps:unknown[]){
 const [data,setData]=useState<T|null>(null);const [failed,setFailed]=useState(false);const [attempt,setAttempt]=useState(0);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{const controller=new AbortController();load(controller.signal).then(value=>{setData(value);setFailed(false);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});return()=>controller.abort();},[...deps,attempt]);
 return {data,failed,retry:()=>setAttempt(n=>n+1)};
}

function Retry({onRetry,label}:{onRetry:()=>void;label:string}){return <p className="wiki-state" role="alert">{label} <button type="button" onClick={onRetry}>Tentar novamente</button></p>;}

/** Documentation home: search first, then the most read pages, subjects and frequently asked questions. */
export default function HelpPage(){
 const [search,setSearch]=useState("");const [query,setQuery]=useState("");const [page,setPage]=useState(1);
 const popular=useLoad<PopularWikiArticle[]>(publicWikiPopular,[]);
 const books=useLoad(signal=>publicWikiBooks(1,signal),[]);
 const faq=useLoad<PublicWikiFaq[]>(publicWikiFaq,[]);
 const results=useLoad(signal=>query?publicWikiArticles(page,query,signal):Promise.resolve(null),[query,page]);
 const submit=(event:FormEvent)=>{event.preventDefault();setPage(1);setQuery(search.trim());};
 const clear=()=>{setSearch("");setQuery("");setPage(1);};
 const bookList:PublicWikiBook[]=books.data?.results??[];
 const found:PublicWikiArticle[]=results.data?.results??[];

 return <div className="wiki-page">
  <section className="wiki-hero" aria-labelledby="wiki-hero-title">
   <p className="wiki-eyebrow">Documentação</p>
   <h1 id="wiki-hero-title">Como podemos ajudar?</h1>
   <form className="wiki-search" role="search" onSubmit={submit}>
    <Search size={18} aria-hidden="true"/>
    <label className="visually-hidden" htmlFor="wiki-search">Pesquisar na documentação</label>
    <input id="wiki-search" type="search" placeholder="Pesquise por cadastro, lançamento, relatório…" maxLength={200} value={search} onChange={event=>setSearch(event.target.value)} autoFocus/>
    {search&&<button type="button" className="wiki-search-clear" onClick={clear} aria-label="Limpar pesquisa"><X size={16}/></button>}
    <button type="submit" className="wiki-button">Pesquisar</button>
   </form>
   <p className="wiki-hero-hint">Guias passo a passo com imagens e vídeos de cada módulo.</p>
  </section>

  {query?<section className="wiki-block" aria-labelledby="wiki-results-title">
   <div className="wiki-block-head"><h2 id="wiki-results-title"><Search size={17}/>Resultados para “{query}”</h2><button type="button" className="wiki-link-button" onClick={clear}>Limpar</button></div>
   {results.failed?<Retry label="Não foi possível pesquisar." onRetry={results.retry}/>:!results.data?<p className="wiki-state" role="status">Pesquisando…</p>:found.length?<>
    <ul className="wiki-result-list">{found.map(item=><li key={item.slug}><Link href={`/ajuda/artigos/${item.slug}`}><FileText size={17}/><span><small>{[item.book_name,item.chapter_name].filter(Boolean).join(" · ")}</small><strong>{item.title}</strong>{item.summary&&<em>{item.summary}</em>}</span><ArrowRight size={15}/></Link></li>)}</ul>
    {(page>1||results.data.next)&&<div className="wiki-pagination"><button disabled={page===1} onClick={()=>setPage(n=>n-1)}>Anterior</button><span>Página {page}</span><button disabled={!results.data.next} onClick={()=>setPage(n=>n+1)}>Próxima</button></div>}
   </>:<p className="wiki-state">Nenhum artigo encontrado. Tente outras palavras ou veja as perguntas frequentes abaixo.</p>}
  </section>:<>
   <section className="wiki-block" aria-labelledby="wiki-popular-title">
    <div className="wiki-block-head"><h2 id="wiki-popular-title"><TrendingUp size={17}/>Mais acessados</h2></div>
    {popular.failed?<Retry label="Não foi possível carregar os mais acessados." onRetry={popular.retry}/>:!popular.data?<div className="wiki-grid">{[0,1,2].map(n=><div key={n} className="wiki-card is-loading" aria-hidden="true"/>)}</div>:popular.data.length?
     <div className="wiki-grid">{popular.data.map((item,index)=><Link key={item.slug} href={`/ajuda/artigos/${item.slug}`} className="wiki-card">
      <span className="wiki-card-rank" aria-hidden="true">{index+1}</span>
      <span className="wiki-card-body"><small>{[item.book_name,item.chapter_name].filter(Boolean).join(" · ")}</small><strong>{item.title}</strong>{item.summary&&<em>{item.summary}</em>}
       {item.views>0&&<span className="wiki-card-meta"><Eye size={13}/>{item.views.toLocaleString("pt-BR")} {item.views===1?"leitura":"leituras"}</span>}</span>
     </Link>)}</div>:<p className="wiki-state">Nenhum artigo publicado ainda.</p>}
   </section>

   <section className="wiki-block" aria-labelledby="wiki-books-title">
    <div className="wiki-block-head"><h2 id="wiki-books-title"><BookOpen size={17}/>Explore por assunto</h2></div>
    {books.failed?<Retry label="Não foi possível carregar os assuntos." onRetry={books.retry}/>:!books.data?<p className="wiki-state" role="status">Carregando assuntos…</p>:bookList.length?
     <div className="wiki-grid is-compact">{bookList.map(book=><Link key={`${book.book_id||"legacy"}-${book.name}`} href={publicWikiBookHref(book.name,book.book_id)} className="wiki-subject">
      <WikiBookIcon name={book.name} size={18}/><span><strong>{book.name}</strong><small>{book.article_count} {book.article_count===1?"artigo":"artigos"}</small></span><ArrowRight size={15}/>
     </Link>)}</div>:<p className="wiki-state">Nenhum assunto publicado ainda.</p>}
   </section>
  </>}

  <section className="wiki-block wiki-faq" aria-labelledby="wiki-faq-title">
   <div className="wiki-block-head"><h2 id="wiki-faq-title"><HelpCircle size={17}/>Perguntas frequentes</h2></div>
   {faq.failed?<Retry label="Não foi possível carregar as perguntas frequentes." onRetry={faq.retry}/>:!faq.data?<p className="wiki-state" role="status">Carregando…</p>:faq.data.length?
    <div className="wiki-faq-list">{faq.data.map(item=><details key={item.id}><summary>{item.category&&<small>{item.category}</small>}<span>{item.question}</span></summary><p>{item.answer}</p></details>)}</div>
    :<p className="wiki-state">Nenhuma pergunta frequente publicada.</p>}
   <p className="wiki-faq-more">Não encontrou o que procurava? <Link href="/contato">Fale com a nossa equipe</Link>.</p>
  </section>
 </div>;
}
