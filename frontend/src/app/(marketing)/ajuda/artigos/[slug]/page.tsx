import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/marketing/MarketingPage";
import { WikiDocument } from "@/components/platform/WikiDocument";
import { WikiRelatedArticles } from "@/components/platform/WikiRelatedArticles";
import { getPublishedWikiArticle } from "@/lib/wikiPublicServer";
import { publicWikiBookHref } from "@/lib/wikiBookLink";
import "../../wiki-public.css";

export const dynamic = "force-dynamic";
type Props = {params:Promise<{slug:string}>};

export async function generateMetadata({params}:Props):Promise<Metadata> {
 const {slug}=await params;const article=await getPublishedWikiArticle(slug);
 if(!article)return {title:"Artigo não encontrado | Fazenda Mais",robots:{index:false,follow:false}};
 const title=`${article.title} | Central de ajuda Fazenda Mais`;
 const description=article.summary||"Orientações da central de ajuda Fazenda Mais.";
 const canonical=`/ajuda/artigos/${encodeURIComponent(article.slug)}`;
 return {title,description,alternates:{canonical},openGraph:{type:"article",title,description,url:canonical,publishedTime:article.published_at,images:[{url:"/og-fazenda-mais-v2.png?v=2",width:1730,height:909,alt:"Fazenda Mais — central de ajuda"}]},twitter:{card:"summary_large_image",title,description,images:["/og-fazenda-mais-v2.png?v=2"]}};
}

export default async function HelpArticlePage({params}:Props){
 const {slug}=await params;const article=await getPublishedWikiArticle(slug);if(!article)notFound();
 return <MarketingPage eyebrow={article.book_name||"Central de ajuda"} title={article.title} description={article.summary}><section className="marketing-section"><div className="marketing-container wiki-article"><Link href="/ajuda">← Voltar à central de ajuda</Link><p className="wiki-meta"><Link href={publicWikiBookHref(article.book_name,article.book_id)}>{article.book_name}</Link>{article.chapter_name?` / ${article.chapter_name}`:""} · Publicado em {new Date(article.published_at).toLocaleDateString("pt-BR",{timeZone:"America/Recife"})}</p><article><WikiDocument body={article.body} showToc/></article><WikiRelatedArticles key={article.slug} slug={article.slug}/></div></section></MarketingPage>;
}
