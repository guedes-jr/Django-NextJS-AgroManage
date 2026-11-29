import "server-only";
import { cache } from "react";
import type { PublicWikiArticle } from "@/services/wikiService";

type SitemapEntry = {slug:string;published_at:string};
// The server reaches Django over loopback HTTP; without this header SECURE_SSL_REDIRECT answers 301 to
// https://127.0.0.1 and the request hangs until the timeout (500 on every article page).
const INTERNAL_HEADERS={"X-Forwarded-Proto":"https"};
const validSlug=(slug:string)=>/^[-a-zA-Z0-9_]{1,180}$/.test(slug);

function backendUrl(path:string):string {
 const base=(process.env.NEXT_PUBLIC_BACKEND_URL||"http://127.0.0.1:8000").replace(/\/+$/,"");
 return `${base}/api/v1/public/wiki/${path}`;
}

export const getPublishedWikiArticle=cache(async (slug:string):Promise<PublicWikiArticle|null>=>{
 if(!validSlug(slug))return null;
 const response=await fetch(backendUrl(`articles/${encodeURIComponent(slug)}/`),{cache:"no-store",credentials:"omit",headers:INTERNAL_HEADERS,signal:AbortSignal.timeout(5000)});
 if(response.status===404)return null;
 if(!response.ok)throw new Error("Não foi possível carregar a central de ajuda.");
 return response.json() as Promise<PublicWikiArticle>;
});

export async function getPublishedWikiSitemap():Promise<SitemapEntry[]> {
 const result:SitemapEntry[]=[];
 for(let page=1;page<=499;page++){
  const response=await fetch(backendUrl(`sitemap/?page=${page}&page_size=100`),{cache:"no-store",credentials:"omit",headers:INTERNAL_HEADERS,signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new Error("Não foi possível carregar o índice da wiki.");
  const data=await response.json() as {results:SitemapEntry[];next:string|null};
  if(!Array.isArray(data.results))throw new Error("Índice da wiki inválido.");
  for(const item of data.results){if(typeof item.slug==="string"&&validSlug(item.slug)&&typeof item.published_at==="string"&&!Number.isNaN(Date.parse(item.published_at)))result.push(item);}
  if(!data.next)break;
 }
 return result;
}
