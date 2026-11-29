"use client";

import Link from "next/link";
import { MarketingPage } from "@/components/marketing/MarketingPage";

export default function HelpArticleError({reset}:{error:Error & {digest?:string};reset:()=>void}) {
 return <MarketingPage eyebrow="Central de ajuda" title="Não foi possível carregar o artigo" description="A central de ajuda está temporariamente indisponível."><section className="marketing-section"><div className="marketing-container"><p role="alert">Tente novamente em instantes.</p><button type="button" className="marketing-button primary" onClick={reset}>Tentar novamente</button> <Link href="/ajuda">Voltar à central de ajuda</Link></div></section></MarketingPage>;
}
