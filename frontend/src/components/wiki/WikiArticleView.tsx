"use client";

import { useEffect, useRef } from "react";
import type { JSONContent } from "@tiptap/react";
import { ListTree } from "lucide-react";
import { WikiDocument } from "@/components/platform/WikiDocument";
import { collectWikiHeadings } from "@/lib/wikiHeadings";
import { publicWikiTrackView } from "@/services/wikiService";

/** Article body with an "on this page" index beside it (above it on small screens); counts one read. */
export function WikiArticleView({ slug, body }: { slug: string; body: JSONContent }) {
  useEffect(() => { publicWikiTrackView(slug); }, [slug]);
  // Step cards appear as they scroll into view (skipped when the visitor prefers less motion).
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const steps = Array.from(root.querySelectorAll<HTMLElement>(".wiki-step"));
    steps.forEach(step => { if (step.getBoundingClientRect().top > window.innerHeight) step.classList.add("is-pending"); });
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.remove("is-pending"); observer.unobserve(entry.target); } }), { rootMargin: "0px 0px -10% 0px" });
    steps.forEach(step => observer.observe(step));
    return () => observer.disconnect();
  }, [body]);
  const headings = collectWikiHeadings(body);
  return <div className="wiki-article-layout" ref={ref}>
    <article className="wiki-article-body"><WikiDocument body={body}/></article>
    {headings.length > 1 && <nav className="wiki-onpage" aria-label="Nesta página">
      <p><ListTree size={15}/>Nesta página</p>
      <ul>{headings.map(item => <li key={item.id} className={item.level === 3 ? "is-sub" : ""}><a href={`#${item.id}`}>{item.text.replace(/^\s*\d{1,2}[.)]\s+/, "")}</a></li>)}</ul>
    </nav>}
  </div>;
}
