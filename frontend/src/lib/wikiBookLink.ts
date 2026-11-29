export function publicWikiBookHref(name:string,bookId:string|null):string {
 const params=new URLSearchParams({nome:name});
 if(bookId)params.set("livro",bookId);else params.set("antigo","1");
 return `/ajuda/livro?${params.toString()}`;
}
