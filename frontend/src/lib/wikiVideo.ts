export type WikiVideo = {provider:"youtube"|"vimeo";videoId:string;title:string};

export function isWikiVideo(value:unknown): value is WikiVideo {
 if(!value || typeof value!=="object")return false;
 const {provider,videoId,title}=value as Record<string,unknown>;
 return typeof title==="string" && !!title.trim() && title.length<=200 && typeof videoId==="string" && ((provider==="youtube" && /^[A-Za-z0-9_-]{11}$/.test(videoId)) || (provider==="vimeo" && /^[0-9]{1,12}$/.test(videoId)));
}

export function parseWikiVideo(link:string,title:string):WikiVideo|null {
 if(!title.trim() || title.trim().length>200 || /[\s\\]/.test(link))return null;
 try {
  const url=new URL(link);
  if(url.protocol!=="https:" || url.username || url.password || url.port)return null;
  const host=url.hostname.toLowerCase();const path=url.pathname.split("/").filter(Boolean);
  let provider:WikiVideo["provider"]|null=null;let videoId="";
  if(host==="youtu.be" && path.length===1){provider="youtube";videoId=path[0];}
  else if(["youtube.com","www.youtube.com","m.youtube.com"].includes(host)){
   if(url.pathname==="/watch"){provider="youtube";videoId=url.searchParams.get("v")||"";}
   else if(path.length===2 && ["embed","shorts","live"].includes(path[0])){provider="youtube";videoId=path[1];}
  } else if(["youtube-nocookie.com","www.youtube-nocookie.com"].includes(host) && path.length===2 && path[0]==="embed"){provider="youtube";videoId=path[1];}
  else if(["vimeo.com","www.vimeo.com"].includes(host) && path.length===1){provider="vimeo";videoId=path[0];}
  else if(host==="player.vimeo.com" && path.length===2 && path[0]==="video"){provider="vimeo";videoId=path[1];}
  if(provider==="vimeo" && url.searchParams.has("h"))return null;
  const result={provider,videoId,title:title.trim()};return isWikiVideo(result)?result:null;
 } catch{return null;}
}

export function wikiVideoUrl(video:WikiVideo):string {
 return video.provider==="youtube"?`https://www.youtube-nocookie.com/embed/${video.videoId}`:`https://player.vimeo.com/video/${video.videoId}`;
}
