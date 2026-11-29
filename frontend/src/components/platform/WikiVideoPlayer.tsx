"use client";

import { useState } from "react";
import { isWikiVideo, wikiVideoUrl } from "@/lib/wikiVideo";

export function WikiVideoPlayer({value}:{value:unknown}) {
 const [loaded,setLoaded]=useState(false);
 if(!isWikiVideo(value))return null;
 const provider=value.provider==="youtube"?"YouTube":"Vimeo";
 return <figure className="wiki-video"><figcaption>{value.title}</figcaption>{loaded?<iframe src={wikiVideoUrl(value)} title={value.title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation"/>:<div className="wiki-video-consent"><p>Este vídeo é disponibilizado pelo {provider}. Ao carregá-lo, seu navegador acessará esse serviço.</p><button type="button" onClick={()=>setLoaded(true)}>Carregar vídeo</button></div>}</figure>;
}
