import Link from "next/link";

export default function HelpArticleNotFound() {
 return <div className="wiki-page"><header className="wiki-article-head"><h1>Artigo não encontrado</h1><p className="wiki-article-summary">O endereço pode ter mudado ou o artigo foi retirado.</p></header>
  <div className="wiki-state-actions"><Link className="wiki-button" href="/ajuda">Pesquisar na documentação</Link></div></div>;
}
