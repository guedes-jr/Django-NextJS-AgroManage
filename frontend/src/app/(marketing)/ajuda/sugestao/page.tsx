"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ImagePlus, Lightbulb, Link2, LogIn, X } from "lucide-react";
import { useWikiSession, wikiEngagementApi, type ImprovementRequest } from "@/components/wiki/wikiEngagement";

const MAX_IMAGES = 5;
const MAX_BYTES = 5 * 1024 * 1024;

/** Improvement suggestion: opens a protocol (Em análise → Em desenvolvimento → Feito) followed in the profile. */
export default function SuggestionPage() {
  const { session, ready } = useWikiSession();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [links, setLinks] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<ImprovementRequest | null>(null);

  useEffect(() => {
    const urls = images.map(file => URL.createObjectURL(file));
    const timer = window.setTimeout(() => setPreviews(urls), 0);
    return () => { window.clearTimeout(timer); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [images]);

  const addImages = (files: FileList | null) => {
    setError("");
    const chosen = Array.from(files || []).filter(file => file.type.startsWith("image/"));
    if (chosen.some(file => file.size > MAX_BYTES)) { setError("Cada imagem pode ter até 5 MB."); return; }
    setImages(current => [...current, ...chosen].slice(0, MAX_IMAGES));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError("");
    const form = new FormData();
    form.append("title", title.trim()); form.append("description", description.trim());
    form.append("links", links.split(/\n+/).map(line => line.trim()).filter(Boolean).join("\n"));
    form.append("page", document.referrer.startsWith(window.location.origin) ? new URL(document.referrer).pathname : "/ajuda");
    images.forEach(file => form.append("images", file));
    try { setCreated(await wikiEngagementApi.createImprovement(form)); }
    catch (failure) {
      const detail = (failure as { response?: { data?: Record<string, unknown> } })?.response?.data;
      const value = detail ? Object.values(detail)[0] : null;
      setError(Array.isArray(value) ? String(value[0]) : typeof value === "string" ? value : "Não foi possível enviar. Tente novamente.");
    } finally { setBusy(false); }
  };

  return <div className="wiki-page wiki-narrow">
    <nav className="wiki-breadcrumb" aria-label="Você está em"><Link href="/ajuda">Documentação</Link><span aria-hidden="true">›</span><span>Sugerir melhoria</span></nav>
    <header className="wiki-article-head">
      <p className="wiki-kicker"><Lightbulb size={14}/>Sugestões</p>
      <h1>Sugerir uma melhoria</h1>
      <p className="wiki-article-summary">Conte o que pode ficar melhor. Sua sugestão vira um protocolo: <strong>Em análise</strong>, depois <strong>Em desenvolvimento</strong> quando aprovada e <strong>Feito</strong> quando concluída.</p>
    </header>
    {!ready ? <p className="wiki-state" role="status">Carregando…</p> : !session ? <div className="wiki-card-panel">
      <p>Para enviar uma sugestão e acompanhar o protocolo, entre com a sua conta.</p>
      <Link className="wiki-button" href="/login?next=%2Fajuda%2Fsugestao"><LogIn size={15}/>Entrar</Link>
    </div> : created ? <div className="wiki-card-panel wiki-success" role="status">
      <CheckCircle2 size={28}/>
      <div><h2 className="wiki-section-title">Protocolo {created.protocol} aberto</h2>
        <p>Status: <span className="wiki-badge is-warning">{created.status_display}</span>. Você acompanha o andamento em <Link href="/home/profile?tab=documentacao">Perfil → Favoritos e sugestões</Link>.</p>
        <button type="button" className="wiki-link-button" onClick={() => { setCreated(null); setTitle(""); setDescription(""); setLinks(""); setImages([]); }}>Enviar outra sugestão</button></div>
    </div> : <form className="wiki-form" onSubmit={submit}>
      <label><span>Título *</span><input value={title} onChange={event => setTitle(event.target.value)} maxLength={160} required minLength={5} placeholder="Ex.: Filtrar matrizes por linhagem"/></label>
      <label><span>Descrição *</span><textarea value={description} onChange={event => setDescription(event.target.value)} rows={6} maxLength={4000} required minLength={10} placeholder="O que você quer fazer, onde está hoje a dificuldade e como imagina que poderia ser."/></label>
      <label><span><Link2 size={14}/>Links (um por linha, até 5)</span><textarea value={links} onChange={event => setLinks(event.target.value)} rows={3} placeholder="https://…"/></label>
      <div className="wiki-upload">
        <span><ImagePlus size={14}/>Imagens (até {MAX_IMAGES}, 5 MB cada)</span>
        <div className="wiki-upload-grid">
          {previews.map((url, index) => <figure key={url}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
            <img src={url} alt={`Imagem ${index + 1}`}/>
            <button type="button" aria-label={`Remover imagem ${index + 1}`} onClick={() => setImages(current => current.filter((_, i) => i !== index))}><X size={13}/></button>
          </figure>)}
          {images.length < MAX_IMAGES && <label className="wiki-upload-add"><ImagePlus size={20}/><span>Adicionar</span>
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple className="visually-hidden" onChange={event => { addImages(event.target.files); event.target.value = ""; }}/></label>}
        </div>
      </div>
      {error && <p className="wiki-engage-error" role="alert">{error}</p>}
      <div className="wiki-form-actions"><button type="submit" className="wiki-button" disabled={busy}>{busy ? "Enviando…" : "Abrir protocolo"}</button></div>
    </form>}
  </div>;
}
