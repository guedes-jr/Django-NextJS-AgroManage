"use client";

import { useEffect, useState } from "react";
import { wikiService, type WikiRevisionDetail } from "@/services/wikiService";
import { WikiDocument } from "./WikiDocument";

export function WikiRevisionPreview({articleId,revisionId,onClose}:{articleId:string;revisionId:string;onClose:()=>void}) {
 const [revision,setRevision]=useState<WikiRevisionDetail|null>(null);const [error,setError]=useState(false);const [attempt,setAttempt]=useState(0);
 useEffect(()=>{const controller=new AbortController();wikiService.revision(articleId,revisionId,controller.signal).then(setRevision).catch(()=>{if(!controller.signal.aborted)setError(true);});return()=>controller.abort();},[articleId,revisionId,attempt]);
 return <section className="wiki-revision-preview" aria-label="Prévia da publicação"><div className="wiki-preview-header"><h3>Prévia da publicação</h3><button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>Fechar prévia</button></div>{error?<p role="alert">Não foi possível carregar a versão. <button type="button" className="btn btn-link btn-sm" onClick={()=>{setError(false);setAttempt(n=>n+1);}}>Tentar novamente</button></p>:!revision?<p role="status">Carregando versão…</p>:<div className="wiki-article"><p className="small text-muted">{revision.book_name}{revision.chapter_name?` / ${revision.chapter_name}`:""} · {new Date(revision.created_at).toLocaleString("pt-BR")}</p><h2>{revision.title}</h2>{revision.summary&&<p>{revision.summary}</p>}<article><WikiDocument body={revision.body} privateMedia idPrefix={`wiki-revision-${revisionId}`}/></article></div>}</section>;
}
