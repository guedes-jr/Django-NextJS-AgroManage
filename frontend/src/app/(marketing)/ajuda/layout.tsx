import type { Metadata } from "next";
import { WikiShell } from "@/components/wiki/WikiShell";
import "./wiki-public.css";

export const metadata:Metadata={title:"Documentação | Fazenda Mais",description:"Guias passo a passo, perguntas frequentes e orientações para aproveitar o Fazenda Mais."};

/** The documentation has its own navigation; only the top bar returns to the landing page. */
export default function HelpLayout({children}:{children:React.ReactNode}){return <WikiShell>{children}</WikiShell>;}
