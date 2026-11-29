"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { MessageSquare, Send, Star, Trash2 } from "lucide-react";
import { wikiEngagementApi, type WikiEngagement } from "./wikiEngagement";

type Ctx = { data: WikiEngagement | null; slug: string; busy: boolean; run: (action: () => Promise<WikiEngagement>) => Promise<boolean>; error: string };
const EngagementContext = createContext<Ctx | null>(null);
const useEngagement = () => useContext(EngagementContext)!;

/** Shared state of one article's favorites, rating, reactions and comments (one request per page). */
export function WikiEngagementProvider({ slug, children }: { slug: string; children: ReactNode }) {
  const [data, setData] = useState<WikiEngagement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    wikiEngagementApi.load(slug, controller.signal).then(setData).catch(() => undefined);
    return () => controller.abort();
  }, [slug]);
  const run = useCallback(async (action: () => Promise<WikiEngagement>) => {
    setBusy(true); setError("");
    try { setData(await action()); return true; }
    catch (failure) {
      const detail = (failure as { response?: { data?: Record<string, unknown> } })?.response?.data;
      const value = detail ? Object.values(detail)[0] : null;
      setError(Array.isArray(value) ? String(value[0]) : typeof value === "string" ? value : "Não foi possível concluir. Tente novamente.");
      return false;
    } finally { setBusy(false); }
  }, []);
  return <EngagementContext.Provider value={{ data, slug, busy, run, error }}>{children}</EngagementContext.Provider>;
}

function LoginHint({ text }: { text: string }) {
  const pathname = usePathname();
  return <p className="wiki-login-hint"><Link href={`/login?next=${encodeURIComponent(pathname || "/ajuda")}`}>Entre</Link> {text}</p>;
}

/** Star beside the title: saves the article in the user's favorites (profile in the system). */
export function WikiFavoriteStar() {
  const { data, slug, busy, run } = useEngagement();
  const pathname = usePathname();
  if (!data) return null;
  if (!data.signed_in) return <Link className="wiki-star" href={`/login?next=${encodeURIComponent(pathname || "/ajuda")}`} title="Entre para favoritar"><Star size={17}/><span>Favoritar</span></Link>;
  return <button type="button" className={`wiki-star${data.favorite ? " is-on" : ""}`} disabled={busy} aria-pressed={data.favorite}
    onClick={() => void run(() => wikiEngagementApi.favorite(slug, !data.favorite))} title={data.favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}>
    <Star size={17} fill={data.favorite ? "currentColor" : "none"}/><span>{data.favorite ? "Favorito" : "Favoritar"}</span>
  </button>;
}

/** Rating, emoji reactions and comments at the end of the article. */
export function WikiEngagementPanel() {
  const { data, slug, busy, run, error } = useEngagement();
  const [body, setBody] = useState("");
  const [hover, setHover] = useState(0);
  if (!data) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await run(() => wikiEngagementApi.comment(slug, body))) setBody("");
  };
  const shown = hover || data.rating.mine || 0;
  return <section className="wiki-engage" aria-labelledby="wiki-engage-title">
    <h2 id="wiki-engage-title" className="wiki-section-title">Este artigo ajudou?</h2>
    <div className="wiki-engage-row">
      <div className="wiki-rating">
        <div className="wiki-rating-stars" role="radiogroup" aria-label="Sua avaliação" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map(score => <button key={score} type="button" role="radio" aria-checked={data.rating.mine === score} aria-label={`${score} de 5`}
            className={score <= shown ? "is-on" : ""} disabled={!data.signed_in || busy} onMouseEnter={() => data.signed_in && setHover(score)}
            onClick={() => void run(() => wikiEngagementApi.rate(slug, score))}><Star size={20} fill={score <= shown ? "currentColor" : "none"}/></button>)}
        </div>
        <small>{data.rating.average ? `${data.rating.average.toLocaleString("pt-BR")} de 5 · ${data.rating.count} ${data.rating.count === 1 ? "avaliação" : "avaliações"}` : "Seja o primeiro a avaliar"}</small>
      </div>
      <div className="wiki-reactions" aria-label="Reações">
        {data.reactions.map(item => {
          const mine = data.my_reactions.includes(item.code);
          return <button key={item.code} type="button" className={`wiki-reaction${mine ? " is-on" : ""}`} aria-pressed={mine} disabled={!data.signed_in || busy}
            onClick={() => void run(() => wikiEngagementApi.react(slug, item.code))} title={data.signed_in ? "Reagir" : "Entre para reagir"}>
            <span aria-hidden="true">{item.emoji}</span><span className="wiki-reaction-count">{item.count}</span>
          </button>;
        })}
      </div>
    </div>
    {!data.signed_in && <LoginHint text="para avaliar, reagir e comentar."/>}
    {error && <p className="wiki-engage-error" role="alert">{error}</p>}

    <h3 className="wiki-subsection-title"><MessageSquare size={16}/>Comentários <span>{data.comments_count}</span></h3>
    {data.signed_in && <form className="wiki-comment-form" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="wiki-comment">Seu comentário</label>
      <textarea id="wiki-comment" rows={3} maxLength={1000} placeholder="Compartilhe uma dúvida ou dica sobre este passo a passo…" value={body} onChange={event => setBody(event.target.value)}/>
      <div><small>{body.length}/1000</small><button type="submit" className="wiki-button" disabled={busy || body.trim().length < 2}><Send size={14}/>Comentar</button></div>
    </form>}
    {data.comments.length ? <ul className="wiki-comments">{data.comments.map(item => <li key={item.id}>
      <span className="wiki-avatar is-small" aria-hidden="true">{item.author[0]}</span>
      <div><p className="wiki-comment-head"><strong>{item.author}</strong><time>{new Date(item.created_at).toLocaleDateString("pt-BR")}</time>
        {item.mine && <button type="button" className="wiki-comment-remove" disabled={busy} onClick={() => void run(() => wikiEngagementApi.removeComment(item.id))} aria-label="Excluir meu comentário"><Trash2 size={13}/></button>}</p>
        <p>{item.body}</p></div>
    </li>)}</ul> : <p className="wiki-state">Nenhum comentário ainda.</p>}
  </section>;
}
