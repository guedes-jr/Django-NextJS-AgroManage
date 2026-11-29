"use client";

import Link from "next/link";

export default function HelpArticleError({reset}:{error:Error & {digest?:string};reset:()=>void}) {
 return <div className="wiki-page"><header className="wiki-article-head"><h1>Não foi possível carregar o artigo</h1><p className="wiki-article-summary">A documentação está temporariamente indisponível.</p></header>
  <div className="wiki-state-actions"><button type="button" className="wiki-button" onClick={reset}>Tentar novamente</button><Link href="/ajuda">Voltar à documentação</Link></div></div>;
}
