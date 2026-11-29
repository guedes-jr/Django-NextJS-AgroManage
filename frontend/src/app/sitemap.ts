import type { MetadataRoute } from "next";
import { getPublishedWikiSitemap } from "@/lib/wikiPublicServer";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://fazendamais.com").replace(/\/+$/, "");

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages:MetadataRoute.Sitemap = ["", "/recursos", "/assinatura", "/contato", "/calculadora", "/demo", "/conteudos", "/conteudos/organizar-custos-rurais", "/conteudos/controle-de-estoque-na-fazenda", "/conteudos/indicadores-de-gestao-rural", "/gestao-pecuaria", "/gestao-agricola", "/controle-de-estoque-rural", "/software-financeiro-rural", "/gestao-multifazendas", "/termos", "/privacidade", "/ajuda"].map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "" ? "weekly" as const : "monthly" as const,
    priority: path === "" ? 1 : 0.7,
  }));
  try {
    const articles=await getPublishedWikiSitemap();
    return [...staticPages,...articles.map(article=>({url:`${siteUrl}/ajuda/artigos/${encodeURIComponent(article.slug)}`,lastModified:new Date(article.published_at),changeFrequency:"monthly" as const,priority:0.6}))];
  } catch {
    return staticPages;
  }
}
