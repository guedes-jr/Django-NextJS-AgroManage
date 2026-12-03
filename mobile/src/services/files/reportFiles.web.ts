export async function shareReportFile(name:string, content:string, format:'pdf'|'csv') {
 if(format==='pdf') {
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;width:0;height:0;border:0';
  frame.setAttribute('aria-hidden','true');
  await new Promise<void>((resolve,reject)=>{
   frame.onload=()=>{
    try {
     if(!frame.contentWindow)throw new Error('Print document unavailable');
     frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});
     frame.contentWindow.print();
     resolve();
    } catch(error) {frame.remove();reject(error);}
   };
   frame.srcdoc=content;
   document.body.appendChild(frame);
  });
  return;
 }
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=url;
 link.download=`${name}.csv`;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
