import {worksheetSlots,type Worksheet,type WorksheetSlot,type WorksheetValues} from './dairyWorksheetContracts';

export type MilkFeed=WorksheetValues['feeds'][number];
export type MilkFeedShortage={slot:WorksheetSlot;item:string;name:string;available:number};

/** Drops incomplete lines (no product or no quantity) before sending. */
export function completeFeeds(feeds:MilkFeed[]):MilkFeed[]{
 return feeds.filter(feed=>!!feed.item&&Number(feed.quantity_kg)>0);
}

/**
 * Stock the server will refuse: the usable stock on the date (stock_kg: active, not expired, received by then)
 * plus what this same entry had already taken from the item (released when it is saved again).
 */
export function feedShortages(feeds:MilkFeed[],saved:MilkFeed[],products:Worksheet['products']):MilkFeedShortage[]{
 const lines=completeFeeds(feeds),needed=new Map<string,number>();
 for(const feed of lines)needed.set(feed.item,(needed.get(feed.item)??0)+Number(feed.quantity_kg));
 return lines.flatMap(feed=>{
  const product=products.find(row=>row.id===feed.item);
  const returned=saved.filter(row=>row.item===feed.item).reduce((sum,row)=>sum+Number(row.quantity_kg||0),0);
  const available=Math.round((Number(product?.stock_kg??0)+returned)*100)/100;
  return (needed.get(feed.item)??0)>available+1e-9?[{slot:feed.slot,item:feed.item,name:product?.name??'—',available}]:[];
 });
}

/** Types not used yet by another line (one line per type: concentrate, roughage, mineral). */
export function freeFeedSlots(feeds:MilkFeed[]):WorksheetSlot[]{
 return worksheetSlots.filter(slot=>!feeds.some(feed=>feed.slot===slot));
}
