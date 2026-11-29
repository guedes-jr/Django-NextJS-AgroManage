import { Node, mergeAttributes } from "@tiptap/core";

export type WikiCalloutVariant = "info" | "warning" | "success";
const variants = new Set<WikiCalloutVariant>(["info", "warning", "success"]);

export const WikiCallout = Node.create({
 name:"wikiCallout",
 group:"block",
 content:"block+",
 defining:true,
 addAttributes(){return {variant:{default:"info",parseHTML:(element:HTMLElement)=>{const value=element.getAttribute("data-wiki-callout");return variants.has(value as WikiCalloutVariant)?value:"info";},renderHTML:(attributes:Record<string,unknown>)=>({"data-wiki-callout":variants.has(attributes.variant as WikiCalloutVariant)?attributes.variant:"info"})}};},
 parseHTML(){return [{tag:"aside[data-wiki-callout]"}];},
 renderHTML({HTMLAttributes}){return ["aside",mergeAttributes(HTMLAttributes),0];},
});
