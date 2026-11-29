export function wikiTableAllowsMerge(rows:number,firstRowSpans:unknown[]):boolean {
 if(!Number.isInteger(rows)||rows<1||rows>20||firstRowSpans.length===0)return false;
 let columns=0;
 for(const value of firstRowSpans){if(typeof value!=="number"||!Number.isInteger(value)||value<1||value>20)return false;columns+=value;}
 return columns<=20;
}
