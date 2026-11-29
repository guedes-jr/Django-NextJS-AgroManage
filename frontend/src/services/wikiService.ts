import type { JSONContent } from "@tiptap/react";
import type { PaginatedResponse } from "@/types";
import { platformApi } from "./platformApi";

export type WikiBook = { id:string; name:string; slug:string; description:string; position:number; updated_at:string };
export type WikiChapter = { id:string; book:string; name:string; description:string; position:number; updated_at:string };
export type WikiArticle = { id:string; book:string; chapter:string|null; slug:string; title:string; summary:string; body:JSONContent; position:number; version:number; is_published:boolean; is_archived:boolean; archived_at:string|null; updated_at:string };
export type PublicWikiArticle = { slug:string; title:string; summary:string; body:JSONContent; book_name:string; book_id:string|null; book_slug:string; chapter_name:string; published_at:string };
export type PublicWikiBook = { name:string; book_id:string|null; book_slug:string; article_count:number };
export type RelatedWikiArticle = Pick<PublicWikiArticle,"slug"|"title"|"summary">;
export type WikiRevision = {id:string;title:string;summary:string;book_name:string;chapter_name:string;chapter_position:number|null;article_position:number;created_at:string;author:string|null;is_current:boolean};
export type WikiRevisionDetail = WikiRevision & {body:JSONContent};
export type WikiArticleFilters = {search:string;book:string;publication:""|"published"|"unpublished";archive:"active"|"archived"|"all"};

export const wikiService = {
  uploadImage: async (file:File) => { const form=new FormData();form.append("file",file);return (await platformApi.post<{id:string}>("platform/wiki/media/",form,{headers:{"Content-Type":"multipart/form-data"}})).data; },
  uploadVideo: async (file:File) => { const form=new FormData();form.append("file",file);form.append("kind","video");return (await platformApi.post<{id:string}>("platform/wiki/media/",form,{headers:{"Content-Type":"multipart/form-data"}})).data; },
  image: async (id:string,signal:AbortSignal) => (await platformApi.get<Blob>(`platform/wiki/media/${encodeURIComponent(id)}/`,{responseType:"blob",signal})).data,
  books: async () => { const rows:WikiBook[]=[];let page=1;let next=true;while(next){const data=(await platformApi.get<PaginatedResponse<WikiBook>>("platform/wiki/books/",{params:{page_size:100,page}})).data;rows.push(...data.results);next=!!data.next;page++;}return rows; },
  createBook: async (payload:Pick<WikiBook,"name"|"slug"|"description"|"position">) => (await platformApi.post<WikiBook>("platform/wiki/books/",payload)).data,
  updateBook: async (id:string,updatedAt:string,payload:Partial<Pick<WikiBook,"name"|"description"|"position">>) => (await platformApi.patch<WikiBook>(`platform/wiki/books/${id}/`,{...payload,expected_updated_at:updatedAt})).data,
  chapters: async (book:string,signal?:AbortSignal) => {const rows:WikiChapter[]=[];let page=1;let next=true;while(next){const data=(await platformApi.get<PaginatedResponse<WikiChapter>>("platform/wiki/chapters/",{params:{book,page_size:100,page},signal})).data;rows.push(...data.results);next=!!data.next;page++;}return rows;},
  createChapter: async (payload:Pick<WikiChapter,"book"|"name"|"description"|"position">) => (await platformApi.post<WikiChapter>("platform/wiki/chapters/",payload)).data,
  updateChapter: async (id:string,updatedAt:string,payload:Partial<Pick<WikiChapter,"name"|"description"|"position">>) => (await platformApi.patch<WikiChapter>(`platform/wiki/chapters/${id}/`,{...payload,expected_updated_at:updatedAt})).data,
  articles: async (page=1,filters?:WikiArticleFilters) => (await platformApi.get<PaginatedResponse<WikiArticle>>("platform/wiki/articles/",{params:{page,page_size:20,...(filters?.search?{search:filters.search}:{}),...(filters?.book?{book:filters.book}:{}),...(filters?.publication?{publication:filters.publication}:{}),...(filters?.archive&&filters.archive!=="active"?{archive:filters.archive}:{})}})).data,
  createArticle: async (payload:Pick<WikiArticle,"book"|"chapter"|"slug"|"title"|"summary"|"body"|"position">) => (await platformApi.post<WikiArticle>("platform/wiki/articles/",payload)).data,
  updateArticle: async (article:WikiArticle) => (await platformApi.patch<WikiArticle>(`platform/wiki/articles/${article.id}/`,{book:article.book,chapter:article.chapter,title:article.title,summary:article.summary,body:article.body,position:article.position,expected_version:article.version})).data,
  publish: async (id:string,version:number,publish:boolean) => (await platformApi.post<WikiArticle>(`platform/wiki/articles/${id}/${publish?"publish":"unpublish"}/`,{expected_version:version})).data,
  archive: async (id:string,version:number,archive:boolean) => (await platformApi.post<WikiArticle>(`platform/wiki/articles/${id}/${archive?"archive":"unarchive"}/`,{expected_version:version})).data,
  revisions: async (id:string,page:number,signal:AbortSignal) => (await platformApi.get<PaginatedResponse<WikiRevision>>(`platform/wiki/articles/${id}/revisions/`,{params:{page},signal})).data,
  revision: async (id:string,revisionId:string,signal:AbortSignal) => (await platformApi.get<WikiRevisionDetail>(`platform/wiki/articles/${id}/revisions/${revisionId}/`,{signal})).data,
  restoreRevision: async (id:string,revisionId:string,version:number) => (await platformApi.post<WikiArticle>(`platform/wiki/articles/${id}/revisions/${revisionId}/restore/`,{expected_version:version})).data,
};

export async function publicWikiArticles(page:number,search:string,signal:AbortSignal,book?:string,bookId?:string,legacy=false) {
 const params=new URLSearchParams({page:String(page),...(search?{search}:{}),...(book?{book}:{}),...(bookId?{book_id:bookId}:{}),...(legacy?{legacy:"1"}:{})});
 const response=await fetch(`/api/v1/public/wiki/articles/?${params}`,{signal,credentials:"omit",cache:"no-store"});
 if(!response.ok)throw new Error("Wiki indisponível");
 return response.json() as Promise<PaginatedResponse<PublicWikiArticle>>;
}
export async function publicWikiBooks(page:number,signal:AbortSignal) {
 const response=await fetch(`/api/v1/public/wiki/books/?page=${page}`,{signal,credentials:"omit",cache:"no-store"});
 if(!response.ok)throw new Error("Wiki indisponível");
 return response.json() as Promise<PaginatedResponse<PublicWikiBook>>;
}
export async function publicWikiArticle(slug:string,signal:AbortSignal) {
 const response=await fetch(`/api/v1/public/wiki/articles/${encodeURIComponent(slug)}/`,{signal,credentials:"omit",cache:"no-store"});
 if(response.status===404)return null;
 if(!response.ok)throw new Error("Wiki indisponível");
 return response.json() as Promise<PublicWikiArticle>;
}
export async function publicWikiRelated(slug:string,signal:AbortSignal) {
 const response=await fetch(`/api/v1/public/wiki/articles/${encodeURIComponent(slug)}/related/`,{signal,credentials:"omit",cache:"no-store"});
 if(!response.ok)throw new Error("Artigos relacionados indisponíveis");
 return response.json() as Promise<RelatedWikiArticle[]>;
}

export type WikiNavigation = { name:string; book_id:string|null; chapters:{ name:string; articles:{ slug:string; title:string }[] }[] }[];
export type PopularWikiArticle = { slug:string; title:string; summary:string; book_name:string; chapter_name:string; views:number };
export type PublicWikiFaq = { id:string; question:string; answer:string; category:string };

async function publicGet<T>(path:string,signal:AbortSignal):Promise<T> {
 const response=await fetch(`/api/v1/public/wiki/${path}`,{signal,credentials:"omit",cache:"no-store"});
 if(!response.ok)throw new Error("Wiki indisponível");
 return response.json() as Promise<T>;
}
/** Side menu of the public documentation (published articles by book and chapter). */
export const publicWikiNavigation=(signal:AbortSignal)=>publicGet<WikiNavigation>("articles/navigation/",signal);
export const publicWikiPopular=(signal:AbortSignal)=>publicGet<PopularWikiArticle[]>("articles/popular/",signal);
export const publicWikiFaq=(signal:AbortSignal)=>publicGet<PublicWikiFaq[]>("faq/",signal);
/** One read per page view (the help home lists the most read). Failures are ignored. */
export function publicWikiTrackView(slug:string) {
 void fetch(`/api/v1/public/wiki/articles/${encodeURIComponent(slug)}/view/`,{method:"POST",credentials:"omit",keepalive:true}).catch(()=>undefined);
}
