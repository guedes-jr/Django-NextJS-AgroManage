"use client";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Headphones, Plus, Save, Trash2 } from "lucide-react";
import { ArticleDraft, SupportArticle, SupportConfig, supportAdminService, supportError } from "@/services/supportService";
const emptyArticle: ArticleDraft = { title: "", kind: "faq", category: "", content: "", video_url: "", is_published: false, position: 0 };
export default function SupportAdminPage() {
  const [config, setConfig] = useState<SupportConfig | null>(null);
  const [articles, setArticles] = useState<SupportArticle[]>([]);
  const [draft, setDraft] = useState<ArticleDraft>(emptyArticle);
  const [editing, setEditing] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"library" | "settings">("library");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [publicationFilter, setPublicationFilter] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [baseline, setBaseline] = useState<ArticleDraft>(emptyArticle);
  const [savedConfig, setSavedConfig] = useState<SupportConfig | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const configDirty = JSON.stringify(config) !== JSON.stringify(savedConfig);
  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return articles.filter(article => (!query || [article.title, article.category, article.content].some(value => value.toLocaleLowerCase("pt-BR").includes(query))) && (!kindFilter || article.kind === kindFilter) && (!publicationFilter || (publicationFilter === "published") === article.is_published));
  }, [articles, search, kindFilter, publicationFilter]);
  const resetEditor = () => { setDraft(emptyArticle); setBaseline(emptyArticle); setEditing(undefined); };
  const discardEditor = () => !dirty || window.confirm("Descartar as alterações não salvas do conteúdo?");
  useEffect(() => {
    if (!dirty && !configDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, configDirty]);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const [settings, items] = await Promise.all([supportAdminService.config(), supportAdminService.articles()]); setConfig(settings); setSavedConfig(settings); setArticles(items); }
    catch (failure) { setError(supportError(failure)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { let active = true; queueMicrotask(() => { if (active) void load(); }); return () => { active = false; }; }, [load]);
  const saveConfiguration = async (event: FormEvent) => {
    event.preventDefault(); if (!config) return;
    setBusy(true); setError(""); setNotice("");
    try { const saved = await supportAdminService.saveConfig(config); setConfig(saved); setSavedConfig(saved); setNotice("Configurações de suporte salvas para todas as organizações."); }
    catch (failure) { setError(supportError(failure)); } finally { setBusy(false); }
  };
  const saveArticle = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { const article = await supportAdminService.saveArticle(draft, editing); setArticles(items => [article, ...items.filter(item => item.id !== article.id)].sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))); resetEditor(); setEditorOpen(false); setNotice(article.is_published ? "Conteúdo publicado para todas as organizações." : "Rascunho salvo. Ele ainda não aparece no suporte."); }
    catch (failure) { setError(supportError(failure)); } finally { setBusy(false); }
  };
  const remove = async (article: SupportArticle) => {
    if (!window.confirm(`Excluir “${article.title}” da base de suporte?`)) return;
    setBusy(true); setError(""); setNotice("");
    try { await supportAdminService.deleteArticle(article.id); setArticles(items => items.filter(item => item.id !== article.id)); if (editing === article.id) { resetEditor(); setEditorOpen(false); } setNotice("Conteúdo excluído."); }
    catch (failure) { setError(supportError(failure)); } finally { setBusy(false); }
  };
  return <>
    <header className="platform-page-header"><div><div className="platform-label">Atendimento e conhecimento</div><h1><Headphones size={25}/> Central de suporte</h1><p>Organize a base de conhecimento e os canais disponíveis para as organizações.</p></div><div className="platform-actions"><button className="btn btn-success" type="button" disabled={busy || loading} onClick={() => { if (!discardEditor()) return; resetEditor(); setTab("library"); setEditorOpen(true); }}><Plus size={16}/> Novo conteúdo</button></div></header>
    {error && <div className="alert alert-danger" role="alert">{error}{!config && <button className="btn btn-sm btn-outline-danger ms-3" onClick={() => void load()}>Tentar novamente</button>}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    {loading ? <p role="status">Carregando suporte…</p> : config && <>
      <div className="row g-2 mb-3">
        {[["Conteúdos", articles.length], ["Publicados", articles.filter(a => a.is_published).length], ["Rascunhos", articles.filter(a => !a.is_published).length], ["Tutoriais", articles.filter(a => a.kind === "tutorial").length]].map(([label, value]) => <div className="col-6 col-md-3" key={label}><div className="platform-card p-3 h-100"><div className="platform-label">{label}</div><strong className="fs-4">{value}</strong></div></div>)}
      </div>
      <nav className="d-flex flex-wrap gap-2 mb-3" aria-label="Áreas da central de suporte">
        <button type="button" className={`btn ${tab === "library" ? "btn-success" : "btn-outline-secondary"}`} aria-pressed={tab === "library"} onClick={() => setTab("library")}>Base de conhecimento</button>
        <button type="button" className={`btn ${tab === "settings" ? "btn-success" : "btn-outline-secondary"}`} aria-pressed={tab === "settings"} onClick={() => setTab("settings")}>Configurações de atendimento{configDirty ? " •" : ""}</button>
      </nav>
      {tab === "settings" ? <form className="platform-card platform-form-card" onSubmit={saveConfiguration}>
        <div className="platform-section-title"><div><h2>Atendimento</h2><p>Configurações aplicadas a todas as organizações.</p></div></div>
        <div className="row g-3">
          <label className="col-md-6 form-label">WhatsApp do suporte<input className="form-control mt-1" value={config.whatsapp_number} onChange={event => setConfig({ ...config, whatsapp_number: event.target.value })} placeholder="5511999999999" maxLength={25}/><small className="text-muted">Informe DDI e DDD. Deixe vazio para desativar o encaminhamento.</small></label>
          <label className="col-md-3 form-label">Perguntas por usuário/dia<input className="form-control mt-1" type="number" min={1} max={100} required value={config.daily_question_limit} onChange={event => setConfig({ ...config, daily_question_limit: Number(event.target.value) })}/></label>
          <div className="col-md-3 d-flex align-items-center"><label className="form-check"><input className="form-check-input" type="checkbox" checked={config.ai_enabled} onChange={event => setConfig({ ...config, ai_enabled: event.target.checked })}/>IA de suporte habilitada</label></div>
          <label className="col-12 form-label">Mensagem de boas-vindas<textarea className="form-control mt-1" rows={4} required maxLength={500} value={config.welcome_message} onChange={event => setConfig({ ...config, welcome_message: event.target.value })}/><small className="text-muted">{config.welcome_message.length}/500 caracteres</small></label>
        </div>
        <p className="small text-muted mt-3 mb-0">Os provedores e modelos utilizados são os configurados em Inteligência artificial.</p>
        <div className="platform-form-footer"><button disabled={busy || !configDirty} className="btn btn-success"><Save size={16}/> Salvar configurações</button></div>
      </form> : <>
        {editorOpen && <form className="platform-card platform-form-card mb-3" onSubmit={saveArticle}>
          <div className="platform-section-title"><div><h2><BookOpen size={18}/> {editing ? "Editar conteúdo" : "Novo conteúdo"}</h2><p>Revise as informações antes de publicar para todas as organizações.</p></div><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => { if (discardEditor()) { resetEditor(); setEditorOpen(false); } }}>Fechar</button></div>
          <div className="row g-3">
            <label className="col-12 form-label">Título<input className="form-control mt-1" required maxLength={200} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
            <label className="col-md-4 form-label">Tipo<select className="form-select mt-1" value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value as ArticleDraft["kind"] })}><option value="faq">Dúvida frequente</option><option value="tutorial">Tutorial</option></select></label>
            <label className="col-md-5 form-label">Categoria<input className="form-control mt-1" maxLength={80} value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })} placeholder="Cadastros, Financeiro, Suínos…"/></label>
            <label className="col-md-3 form-label">Ordem<input className="form-control mt-1" type="number" min={0} required value={draft.position} onChange={event => setDraft({ ...draft, position: Number(event.target.value) })}/></label>
            <label className="col-12 form-label">Conteúdo e passos do procedimento<textarea className="form-control mt-1" rows={8} required maxLength={12000} value={draft.content} onChange={event => setDraft({ ...draft, content: event.target.value })}/><small className="text-muted">{draft.content.length}/12000 caracteres</small></label>
            <label className="col-12 form-label">Vídeo ou material complementar (HTTPS, opcional)<input className="form-control mt-1" type="url" value={draft.video_url} onChange={event => setDraft({ ...draft, video_url: event.target.value })}/></label>
            <div className="col-12"><label className="form-check"><input className="form-check-input" type="checkbox" checked={draft.is_published} onChange={event => setDraft({ ...draft, is_published: event.target.checked })}/>Publicar para todas as organizações</label></div>
          </div>
          <div className="platform-form-footer"><button disabled={busy} className="btn btn-success"><Save size={16}/> {busy ? "Salvando…" : "Salvar conteúdo"}</button></div>
        </form>}
        <section className="platform-card p-3" aria-labelledby="support-library-title">
          <div className="platform-section-title"><div><h2 id="support-library-title">Dúvidas e tutoriais</h2><p>{visible.length} de {articles.length} conteúdo(s)</p></div></div>
          <div className="row g-2 mb-3">
            <label className="col-md-6 form-label">Pesquisar<input type="search" className="form-control mt-1" placeholder="Título, categoria ou conteúdo" value={search} onChange={event => setSearch(event.target.value)}/></label>
            <label className="col-sm-6 col-md-3 form-label">Tipo<select className="form-select mt-1" value={kindFilter} onChange={event => setKindFilter(event.target.value)}><option value="">Todos</option><option value="faq">Dúvidas frequentes</option><option value="tutorial">Tutoriais</option></select></label>
            <label className="col-sm-6 col-md-3 form-label">Publicação<select className="form-select mt-1" value={publicationFilter} onChange={event => setPublicationFilter(event.target.value)}><option value="">Todas</option><option value="published">Publicados</option><option value="draft">Rascunhos</option></select></label>
          </div>
          {visible.length ? visible.map(article => <div className="d-flex flex-wrap gap-3 justify-content-between align-items-center border-top py-3" key={article.id}><div><strong>{article.title}</strong><p className="small text-muted mb-1">{article.kind === "faq" ? "Dúvida frequente" : "Tutorial"} · {article.category || "Geral"} · Ordem {article.position}</p><span className={`platform-pill ${article.is_published ? "success" : ""}`}>{article.is_published ? "Publicado" : "Rascunho"}</span></div><div className="d-flex gap-2"><button type="button" disabled={busy} className="btn btn-sm btn-outline-secondary" onClick={() => { if (!discardEditor()) return; const next = { title: article.title, kind: article.kind, category: article.category, content: article.content, video_url: article.video_url, is_published: article.is_published, position: article.position }; setEditing(article.id); setDraft(next); setBaseline(next); setEditorOpen(true); setNotice(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Editar</button><button type="button" disabled={busy} className="btn btn-sm btn-outline-danger" aria-label={`Excluir ${article.title}`} onClick={() => void remove(article)}><Trash2 size={16}/></button></div></div>) : <p className="text-muted mb-0">{articles.length ? "Nenhum conteúdo corresponde aos filtros." : "Nenhum conteúdo cadastrado."}</p>}
        </section>
      </>}
    </>}
  </>;
}
