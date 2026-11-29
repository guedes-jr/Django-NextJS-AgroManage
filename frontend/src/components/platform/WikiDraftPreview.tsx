"use client";

import type { JSONContent } from "@tiptap/react";
import { WikiDocument } from "./WikiDocument";

export function WikiDraftPreview({title,summary,bookName,body,onClose}:{title:string;summary:string;bookName:string;body:JSONContent;onClose:()=>void}) {
 return <section className="wiki-revision-preview" aria-label="Prévia do rascunho"><div className="wiki-preview-header"><h3>Prévia do rascunho</h3><button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>Fechar prévia</button></div><p className="small text-muted mt-2">Esta prévia inclui alterações ainda não salvas e não publica o artigo.</p><div className="wiki-article"><p className="small text-muted">{bookName||"Livro não selecionado"}</p><h2>{title.trim()||"Artigo sem título"}</h2>{summary&&<p>{summary}</p>}<article><WikiDocument body={body} privateMedia showToc idPrefix="wiki-draft"/></article></div></section>;
}
