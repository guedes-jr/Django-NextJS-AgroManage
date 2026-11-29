export type WikiImageSize = "small"|"medium"|"full";
export type WikiImageAlign = "left"|"center"|"right";

export function wikiImagePresentation(attrs:Record<string,unknown>|undefined){
 const size:WikiImageSize=attrs?.size==="small"||attrs?.size==="medium"?attrs.size:"full";
 const align:WikiImageAlign=attrs?.align==="center"||attrs?.align==="right"?attrs.align:"left";
 const caption=typeof attrs?.caption==="string"?attrs.caption:"";
 return {size,align,caption,className:`wiki-figure wiki-figure-${size} wiki-figure-${align}`};
}
