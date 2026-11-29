import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, Clock, ListOrdered } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { WikiRelatedArticles } from "@/components/platform/WikiRelatedArticles";
import { WikiArticleView } from "@/components/wiki/WikiArticleView";
import { WikiEngagementPanel, WikiEngagementProvider, WikiFavoriteStar } from "@/components/wiki/WikiArticleEngagement";
import { getPublishedWikiArticle } from "@/lib/wikiPublicServer";
import { publicWikiBookHref } from "@/lib/wikiBookLink";

export const dynamic = "force-dynamic";
type Props = {params:Promise<{slug:string}>};

const textOf=(node:JSONContent):string=>node.type==="text"?(node.text||""):(node.content||[]).map(textOf).join(" ");
function readingStats(body:JSONContent){
 const words=textOf(body).split(/\s+/).filter(Boolean).length;
 const steps=(body.content||[]).filter(node=>node.type==="heading"&&node.attrs?.level!==3&&/^\s*\d{1,2}[.)]\s+/.test(textOf(node))).length;
 return {minutes:Math.max(1,Math.round(words/180)),steps};
}

export async function generateMetadata({params}:Props):Promise<Metadata> {
 const {slug}=await params;const article=await getPublishedWikiArticle(slug);
 if(!article)return {title:"Artigo não encontrado | Fazenda Mais",robots:{index:false,follow:false}};
 const title=`${article.title} | Documentação Fazenda Mais`;
 const description=article.summary||"Documentação do Fazenda Mais.";
 const canonical=`/ajuda/artigos/${encodeURIComponent(article.slug)}`;
 return {title,description,alternates:{canonical},openGraph:{type:"article",title,description,url:canonical,publishedTime:article.published_at,images:[{url:"/og-fazenda-mais-v2.png?v=2",width:1730,height:909,alt:"Fazenda Mais — documentação"}]},twitter:{card:"summary_large_image",title,description,images:["/og-fazenda-mais-v2.png?v=2"]}};
}

export default async function HelpArticlePage({params}:Props){
 const {slug}=await params;const article=await getPublishedWikiArticle(slug);if(!article)notFound();
 const {minutes,steps}=readingStats(article.body);
 return <WikiEngagementProvider slug={article.slug}><div className="wiki-page wiki-article-page">
  <nav className="wiki-breadcrumb" aria-label="Você está em">
   <Link href="/ajuda">Documentação</Link><ChevronRight size={13} aria-hidden="true"/>
   <Link href={publicWikiBookHref(article.book_name,article.book_id)}>{article.book_name}</Link>
   {article.chapter_name&&<><ChevronRight size={13} aria-hidden="true"/><span>{article.chapter_name}</span></>}
  </nav>
  <header className="wiki-article-head">
   <div className="wiki-title-row"><h1>{article.title}</h1><WikiFavoriteStar/></div>
   {article.summary&&<p className="wiki-article-summary">{article.summary}</p>}
   <ul className="wiki-article-meta">
    <li><Clock size={14}/>{minutes} min de leitura</li>
    {steps>0&&<li><ListOrdered size={14}/>{steps} etapas</li>}
    <li><CalendarDays size={14}/>Atualizado em {new Date(article.published_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</li>
   </ul>
  </header>
  <WikiArticleView slug={article.slug} body={article.body}/>
  <WikiEngagementPanel/>
  <WikiRelatedArticles key={article.slug} slug={article.slug}/>
 </div></WikiEngagementProvider>;
}
