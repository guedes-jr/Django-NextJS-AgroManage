"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/react";
import { wikiService } from "@/services/wikiService";
import { WikiVideoPlayer } from "./WikiVideoPlayer";
import { collectWikiHeadings, wikiHeadingId } from "@/lib/wikiHeadings";
import { wikiImagePresentation } from "@/lib/wikiImage";

function PrivateImage({id,alt,className,caption}:{id:string;alt:string;className:string;caption:string}) {
 const [url,setUrl]=useState("");const [failed,setFailed]=useState(false);
 useEffect(()=>{const controller=new AbortController();let objectUrl="";wikiService.image(id,controller.signal).then(blob=>{objectUrl=URL.createObjectURL(blob);if(controller.signal.aborted)URL.revokeObjectURL(objectUrl);else setUrl(objectUrl);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};},[id]);
 return <figure className={className}>{url?<img src={url} alt={alt}/>:<span role={failed?"alert":"status"}>{failed?"Não foi possível carregar a imagem.":"Carregando imagem…"}</span>}{caption&&<figcaption>{caption}</figcaption>}</figure>;
}

function PrivateVideo({id,title}:{id:string;title:string}) {
 const [url,setUrl]=useState("");const [failed,setFailed]=useState(false);
 useEffect(()=>{const controller=new AbortController();let objectUrl="";wikiService.image(id,controller.signal).then(blob=>{objectUrl=URL.createObjectURL(blob);if(controller.signal.aborted)URL.revokeObjectURL(objectUrl);else setUrl(objectUrl);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};},[id]);
 return <figure className="wiki-video"><figcaption>{title}</figcaption>{url?<video controls preload="metadata" src={url} aria-label={title}/>:<span role={failed?"alert":"status"}>{failed?"Não foi possível carregar o vídeo.":"Carregando vídeo…"}</span>}</figure>;
}

const STEP=/^\s*(\d{1,2})[.)]\s+/;
const textOf=(node:JSONContent):string=>node.type==="text"?(node.text||""):(node.content||[]).map(textOf).join("");
/** Sections that start with a level-2 heading "N. …" become numbered step cards; other content stays as is.
 * Keys and heading ids are kept, so the table of contents keeps working. */
function groupSteps(doc:JSONContent,rendered:ReactNode[]):ReactNode[] {
 const out:ReactNode[]=[];let current:{n:string;items:ReactNode[];key:string}|null=null;
 const flush=()=>{if(current)out.push(<section key={`step-${current.key}`} className="wiki-step"><span className="wiki-step-number" aria-hidden="true">{current.n}</span><div className="wiki-step-body">{current.items}</div></section>);current=null;};
 (doc.content||[]).forEach((node,index)=>{
  const match=node.type==="heading"&&node.attrs?.level!==3?STEP.exec(textOf(node)):null;
  if(node.type==="heading"&&node.attrs?.level!==3){flush();if(match){current={n:match[1],items:[rendered[index]],key:String(index)};return;}}
  if(current)current.items.push(rendered[index]);else out.push(rendered[index]);
 });
 flush();return out;
}

function renderNode(node:JSONContent,key:string,privateMedia:boolean,idPrefix:string):ReactNode {
 if(node.type==="text"){let text:ReactNode=node.text;for(const mark of node.marks||[]){if(mark.type==="bold")text=<strong>{text}</strong>;if(mark.type==="italic")text=<em>{text}</em>;if(mark.type==="underline")text=<u>{text}</u>;if(mark.type==="strike")text=<s>{text}</s>;if(mark.type==="code")text=<code>{text}</code>;if(mark.type==="link" && typeof mark.attrs?.href === "string"){try{const url=new URL(mark.attrs.href);if(url.protocol==="https:" && !url.username && !url.password && !/[\s\\]/.test(mark.attrs.href))text=<a href={url.href} target="_blank" rel="noopener noreferrer">{text}</a>;}catch{/* Ignore malformed links. */}}}return <span key={key}>{text}</span>;}
 const children=node.content?.map((child,index)=>renderNode(child,`${key}-${index}`,privateMedia,idPrefix));
 if(node.type==="doc")return <div key={key}>{groupSteps(node,children||[])}</div>;
 if(node.type==="heading")return node.attrs?.level===3?<h3 id={wikiHeadingId(key,idPrefix)} key={key}>{children}</h3>:<h2 id={wikiHeadingId(key,idPrefix)} key={key}>{children}</h2>;
 if(node.type==="paragraph")return <p key={key}>{children}</p>;
 if(node.type==="hardBreak")return <br key={key}/>;
 if(node.type==="codeBlock")return <pre key={key}><code>{children}</code></pre>;
 if(node.type==="wikiCallout"){const variant=node.attrs?.variant;if(variant!=="info"&&variant!=="warning"&&variant!=="success")return null;const label=variant==="warning"?"Atenção":variant==="success"?"Dica":"Informação";return <aside key={key} className={`wiki-callout wiki-callout-${variant}`} aria-label={label}><strong className="wiki-callout-label">{label}</strong>{children}</aside>;}
 if(node.type==="bulletList")return <ul key={key}>{children}</ul>;
 if(node.type==="orderedList")return <ol key={key}>{children}</ol>;
 if(node.type==="listItem")return <li key={key}>{children}</li>;
 if(node.type==="wikiImage" && typeof node.attrs?.assetId === "string" && /^[0-9a-f-]{36}$/i.test(node.attrs.assetId)){const id=node.attrs.assetId;const alt=typeof node.attrs.alt==="string"?node.attrs.alt:"";const presentation=wikiImagePresentation(node.attrs);return privateMedia?<PrivateImage key={`${key}-${id}`} id={id} alt={alt} className={presentation.className} caption={presentation.caption}/>:<figure key={key} className={presentation.className}><img src={`/api/v1/public/wiki/media/${id}/`} alt={alt}/>{presentation.caption&&<figcaption>{presentation.caption}</figcaption>}</figure>;}
 if(node.type==="wikiVideo")return <WikiVideoPlayer key={`${key}-${node.attrs?.provider}-${node.attrs?.videoId}`} value={node.attrs}/>;
 if(node.type==="wikiUploadedVideo" && typeof node.attrs?.assetId==="string" && /^[0-9a-f-]{36}$/i.test(node.attrs.assetId) && typeof node.attrs?.title==="string"){const id=node.attrs.assetId;const title=node.attrs.title;return privateMedia?<PrivateVideo key={`${key}-${id}`} id={id} title={title}/>:<figure key={key} className="wiki-video"><figcaption>{title}</figcaption><video controls preload="metadata" src={`/api/v1/public/wiki/media/${id}/`} aria-label={title}/></figure>;}
 if(node.type==="table")return <div key={key} className="wiki-table-wrapper"><table><tbody>{children}</tbody></table></div>;
 if(node.type==="tableRow")return <tr key={key}>{children}</tr>;
 if(node.type==="tableHeader")return <th key={key} colSpan={node.attrs?.colspan} rowSpan={node.attrs?.rowspan}>{children}</th>;
 if(node.type==="tableCell")return <td key={key} colSpan={node.attrs?.colspan} rowSpan={node.attrs?.rowspan}>{children}</td>;
 return null;
}

export function WikiDocument({body,privateMedia=false,showToc=false,idPrefix="wiki-heading"}:{body:JSONContent;privateMedia?:boolean;showToc?:boolean;idPrefix?:string}){const headings=showToc?collectWikiHeadings(body,idPrefix):[];return <div className="wiki-document">{headings.length>0&&<nav className="wiki-toc" aria-label="Nesta página"><p>Nesta página</p><ul>{headings.map(heading=><li key={heading.id} className={heading.level===3?"wiki-toc-subheading":""}><a href={`#${heading.id}`}>{heading.text}</a></li>)}</ul></nav>}{renderNode(body,"root",privateMedia,idPrefix)}</div>;}
