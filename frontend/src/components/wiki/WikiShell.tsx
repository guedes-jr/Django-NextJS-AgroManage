"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Home, LayoutDashboard, Lightbulb, LogIn, Menu, PanelLeftClose, PanelLeftOpen, Star, X } from "lucide-react";
import { useWikiSession } from "./wikiEngagement";
import { WikiBookIcon } from "./wikiBookIcon";
import { publicWikiNavigation, type WikiNavigation } from "@/services/wikiService";

const STORAGE_KEY = "wiki-sidebar-collapsed";

function readCollapsed() {
  try { return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1"; } catch { return false; }
}

/** Documentation shell: own top bar (only "back to the site"), collapsible side navigation and content. */
export function WikiShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [tree, setTree] = useState<WikiNavigation | null>(null);
  const [failed, setFailed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [closedBooks, setClosedBooks] = useState<string[]>([]);
  const [menu, setMenu] = useState(false);
  const { session, ready } = useWikiSession();
  const initials = session?.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";

  useEffect(() => { const timer = window.setTimeout(() => setCollapsed(readCollapsed()), 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => {
    const controller = new AbortController();
    publicWikiNavigation(controller.signal).then(setTree).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => setDrawer(false), 0); return () => window.clearTimeout(timer); }, [pathname]);

  const toggleCollapsed = () => setCollapsed(current => {
    const next = !current;
    try { window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0"); } catch { /* per-viewer convenience only */ }
    return next;
  });
  const toggleBook = (name: string) => setClosedBooks(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name]);
  const active = (slug: string) => pathname === `/ajuda/artigos/${slug}`;

  return <div className={`wiki-shell${collapsed ? " is-collapsed" : ""}${drawer ? " has-drawer" : ""}`}>
    <header className="wiki-topbar">
      <button type="button" className="wiki-icon-button wiki-drawer-toggle" onClick={() => setDrawer(value => !value)} aria-label={drawer ? "Fechar menu" : "Abrir menu"} aria-expanded={drawer}>
        {drawer ? <X size={18}/> : <Menu size={18}/>}
      </button>
      <Link href="/ajuda" className="wiki-brand" aria-label="Documentação Fazenda Mais">
        <Image src="/logo_agro_leaf.png" alt="" width={28} height={28}/>
        <span><strong>Fazenda Mais</strong><small>Documentação</small></span>
      </Link>
      <Link href="/" className="wiki-back"><ArrowLeft size={16}/><span>Voltar ao site</span></Link>
      {ready && (session ? <div className="wiki-profile">
        <button type="button" className="wiki-profile-button" onClick={() => setMenu(value => !value)} aria-expanded={menu} aria-haspopup="menu">
          <span className="wiki-avatar" aria-hidden="true">{initials}</span><span className="wiki-profile-name">{session.name.split(" ")[0]}</span><ChevronDown size={14}/>
        </button>
        {menu && <div className="wiki-profile-menu" role="menu">
          <p>{session.name}</p>
          <Link role="menuitem" href="/home" onClick={() => setMenu(false)}><LayoutDashboard size={15}/>Acessar o sistema</Link>
          <Link role="menuitem" href="/home/profile?tab=documentacao" onClick={() => setMenu(false)}><Star size={15}/>Favoritos e sugestões</Link>
          <Link role="menuitem" href="/ajuda/sugestao" onClick={() => setMenu(false)}><Lightbulb size={15}/>Sugerir melhoria</Link>
        </div>}
      </div> : <Link href={`/login?next=${encodeURIComponent(pathname || "/ajuda")}`} className="wiki-login"><LogIn size={16}/><span>Entrar</span></Link>)}
    </header>
    <aside className="wiki-sidebar" aria-label="Navegação da documentação">
      <div className="wiki-sidebar-head">
        <span>Conteúdo</span>
        <button type="button" className="wiki-icon-button wiki-collapse" onClick={toggleCollapsed} aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"} aria-expanded={!collapsed}>
          {collapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
        </button>
      </div>
      <nav className="wiki-nav">
        <Link href="/ajuda" className={`wiki-nav-home${pathname === "/ajuda" ? " is-active" : ""}`} aria-current={pathname === "/ajuda" ? "page" : undefined} title="Início"><Home size={16}/><span>Início</span></Link>
        {failed && <p className="wiki-nav-note" role="alert">Não foi possível carregar o menu.</p>}
        {!tree && !failed && <p className="wiki-nav-note" role="status">Carregando…</p>}
        {tree?.map(book => {
          const open = !closedBooks.includes(book.name);
          return <div key={book.name} className="wiki-nav-book">
            <button type="button" className="wiki-nav-book-title" onClick={() => toggleBook(book.name)} aria-expanded={open} title={book.name}>
              <WikiBookIcon name={book.name}/><span>{book.name}</span>{open ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
            </button>
            {open && book.chapters.map(chapter => <div key={chapter.name || "_"} className="wiki-nav-chapter">
              {chapter.name && <p className="wiki-nav-chapter-title">{chapter.name}</p>}
              <ul>{chapter.articles.map(article => <li key={article.slug}>
                <Link href={`/ajuda/artigos/${article.slug}`} className={active(article.slug) ? "is-active" : ""} aria-current={active(article.slug) ? "page" : undefined}>{article.title}</Link>
              </li>)}</ul>
            </div>)}
          </div>;
        })}
      </nav>
    </aside>
    {drawer && <button type="button" className="wiki-scrim" aria-label="Fechar menu" onClick={() => setDrawer(false)}/>}
    <div className="wiki-content">
      <main id="marketing-main" className="wiki-main">{children}</main>
      <footer className="wiki-footer">
        <div className="wiki-footer-suggest">
          <span className="wiki-footer-icon"><Lightbulb size={18}/></span>
          <div><strong>Tem uma ideia para melhorar o sistema?</strong><p>Envie sua sugestão com imagens e links. Você acompanha o protocolo no seu perfil.</p></div>
          <Link href="/ajuda/sugestao" className="wiki-button">Sugerir melhoria</Link>
        </div>
        <div className="wiki-footer-bottom"><span>© {new Date().getFullYear()} Fazenda Mais</span><nav aria-label="Rodapé"><Link href="/ajuda">Documentação</Link><Link href="/ajuda/sugestao">Sugestões</Link><Link href="/contato">Contato</Link><Link href="/">Site</Link></nav></div>
      </footer>
    </div>
  </div>;
}
