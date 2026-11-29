import type { JSONContent } from "@tiptap/react";

export type WikiHeading = {id:string;text:string;level:2|3};
export function wikiHeadingId(path:string,prefix="wiki-heading"){return `${prefix}-${path}`;}

export function collectWikiHeadings(body:JSONContent,prefix="wiki-heading"):WikiHeading[] {
 const result:WikiHeading[]=[];
 const textOf=(node:JSONContent):string=>node.type==="text"?(node.text||""):(node.content||[]).map(textOf).join("");
 const visit=(node:JSONContent,path:string)=>{
  if(node.type==="heading"){
   const text=textOf(node).trim().replace(/\s+/g," ");
   if(text)result.push({id:wikiHeadingId(path,prefix),text,level:node.attrs?.level===3?3:2});
  }
  node.content?.forEach((child,index)=>visit(child,`${path}-${index}`));
 };
 visit(body,"root");return result;
}
