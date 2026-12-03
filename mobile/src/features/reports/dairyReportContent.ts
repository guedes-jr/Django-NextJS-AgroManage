import type {Language} from '../../i18n/messages';
import {dairyReproductionMessages} from '../cattle/dairyReproductionMessages';
import {dairySituations} from '../cattle/dairyReproductionContracts';
import {tankQualityMessages} from '../milk/tankQualityMessages';
import type {DairyReport} from './contracts';
import {dairyReportDetails,dairyReportMessages} from './dairyReportMessages';

type Cell = string|number|null|undefined;
export type ReportSection = {title:string; columns:string[]; rows:string[][]; chart?:{type:'donut'|'monthly';values:number[][]}; note?:string};
export type ReportContent = {metrics:[string,string][]; sections:ReportSection[]};

export function dairyReportContent(report:DairyReport,language:Language):ReportContent {
 const t=dairyReportMessages[language], details=dairyReportDetails[language];
 const label=(key:string)=>details[key]??'—';
 const col=(...keys:string[])=>keys.map(key=>label(`col.${key}`));
 const numberFormat=new Intl.NumberFormat(language,{maximumFractionDigits:2});
 const currencyFormat=new Intl.NumberFormat(language,{style:'currency',currency:'BRL'});
 const n=(value:Cell,unit='')=>value==null?'—':`${numberFormat.format(Number(value))}${unit}`;
 const money=(value:Cell)=>value==null?'—':currencyFormat.format(Number(value));
 const dateFormat=new Intl.DateTimeFormat(language,{dateStyle:'short',timeZone:'UTC'});
 const monthFormat=new Intl.DateTimeFormat(language,{month:'short',year:'2-digit',timeZone:'UTC'});
 const date=(value:string|null)=>value?dateFormat.format(new Date(`${value}T12:00:00Z`)):'—';
 const name=(row:{name:string;identifier:string})=>row.name?`${row.name} · ${row.identifier}`:row.identifier;
 const age=(value:{years:number;months:number}|null)=>value?new Intl.NumberFormat(language,{style:'unit',unit:'year',unitDisplay:'short'}).format(value.years)+' '+new Intl.NumberFormat(language,{style:'unit',unit:'month',unitDisplay:'short'}).format(value.months):'—';
 const situation=(value:string)=>{
  const key=dairySituations.find(option=>option===value);
  return key?dairyReproductionMessages[language].situation[key]:'—';
 };
 const section=(title:string,columns:string[],rows:string[][],extra?:Pick<ReportSection,'chart'|'note'>):ReportSection=>({title,columns,rows,...extra});
 const pairs=(title:string,rows:[string,string][],note?:string)=>section(title,['',label('col.value')],rows,{note});
 const metrics=(items:[string,Cell,string?][]):[string,string][]=>items.map(([title,value,format])=>[title,format==='money'?money(value):n(value,format)]);
 const result=(values:{revenue:Cell;feed:Cell;repro:Cell;margin:Cell},note?:string)=>pairs(t.result,[
  [t['result.revenue'],money(values.revenue)],[t['result.feed'],money(values.feed)],
  [t['result.repro'],money(values.repro)],[t['result.margin'],money(values.margin)],
 ],note);
 const procedures=(rows:{name:string;count:number;value:string}[])=>section(t.procedures,col('procedure','count','amount'),rows.map(row=>[row.name,n(row.count),money(row.value)]));
 const animals=(title:string,rows:{name:string;count:number}[],fallback:string,chart?:'donut')=>section(title,['',t.animals],rows.map(row=>[row.name||fallback,n(row.count)]),{chart:chart?{type:chart,values:rows.map(row=>[row.count])}:undefined});
 const months=(rows:{month:string;inseminations:number;pregnancies:number;births:number}[],pregnancies=false)=>section(
  t.monthly,['',t.inseminations,...(pregnancies?[t.pregnancies]:[]),t.births],
  rows.map(row=>[monthFormat.format(new Date(`${row.month}-01T12:00:00Z`)),n(row.inseminations),...(pregnancies?[n(row.pregnancies)]:[]),n(row.births)]),{chart:{type:'monthly',values:rows.map(row=>[row.inseminations,...(pregnancies?[row.pregnancies]:[]),row.births])}},
 );
 const days=label('ind.days_open');
 const indicatorValue=(row:{value:string|null;unit:string})=>{
  if(row.unit==='R$')return money(row.value);
  const units:Record<string,string>={days:' d',months:' m','L':' L','L/day':' L/d','%':'%'};
  return n(row.value,units[row.unit]??(row.unit?` ${row.unit}`:''));
 };
 switch(report.tab){
  case 'resumo': {
   const m=report.money, r=report.reproduction;
   const composition=report.composition.map(row=>({name:t[`comp.${row.key}` as keyof typeof t]??row.key,count:row.count}));
   const note=[t.resultNote,m.missing_cost_count?label('result.missing').replace('{count}',n(m.missing_cost_count)):null].filter(Boolean).join(' ');
   return {metrics:metrics([[t.animals,report.header.animals],[t.pregnancyRate,report.header.pregnancy_rate,'%'],
    [t.revenue,m.revenue,'money'],[t.feedCost,m.feed_cost,'money'],[t.reproCost,m.reproduction_cost,'money'],[t.margin,m.margin,'money']]),
    sections:[animals(t.composition,composition,'—','donut'),months(report.monthly),
     pairs(t.reproPeriod,Object.entries(r).map(([key,value])=>[t[`rp.${key}` as keyof typeof t]??key,n(value)])),
     result({revenue:m.revenue,feed:m.feed_cost,repro:Number(m.reproduction_cost)+Number(m.medicine_cost),margin:m.margin},note),
     section(t.attention,[],[],{note:report.attention.overdue?t.attentionText.replace('{count}',n(report.attention.overdue)):t.attentionNone}),
    ]};
  }
  case 'indicadores': {
   const v=report.tiles;
   const indicatorRows=(rows:typeof report.quick)=>rows.map(row=>[label(`ind.${row.key}`),indicatorValue(row),
    details[`ind.${row.key}.target`]??(row.target==null?'—':`${row.target}${row.unit==='%'?'%':row.unit==='days'?' d':''}`),
    t[`status.${row.status}`],label(`ind.${row.key}.help`)]);
   const cols=col('indicator','value','target','status','meaning');
   return {metrics:metrics([[t.pregnancyRate,v.pregnancy_rate,'%'],[t.conception,v.conception,'%'],
    [label('t.dim'),v.average_dim,' d'],[label('t.milkPerCow'),v.milk_per_cow,' L'],[label('t.scc'),v.scc],[days,v.days_open,' d']]),
    sections:[section(t.quick,cols,indicatorRows(report.quick),{note:report.quick.length?undefined:t.quickNone}),
     ...report.sections.map(item=>section(t[`section.${item.key}` as keyof typeof t]??item.key,cols,indicatorRows(item.rows))),
     section(t.phases,['phase.col','phase.cows','phase.share','phase.milk'].map(label),report.lactation_phases.map(row=>[
      label(`phase.${row.phase}`),n(row.cows),n(row.share,'%'),n(row.milk,' L'),
     ]),{note:`${label('phase.over').replace('{count}',n(report.over_305))} ${label('phase.note')}`}),
    ]};
  }
  case 'custo':
   return {metrics:metrics([[t.costLiter,report.cost_per_liter,'money'],[t.price,report.price,'money'],
    [t.profit,report.profit_per_liter,'money'],[t.costKg,report.cost_per_kg,'money']]),
    sections:[section(label('cost.where'),['',label('cost.col.period'),label('cost.col.liter')],
     report.rows.map(row=>[t[`cost.row.${row.key}` as keyof typeof t]??row.key,money(row.value),money(row.per_liter)]),
     {note:[!report.can_calculate?t.cannot:null,label('cost.note').replace('{liters}',n(report.liters)).replace('{days}',n(report.period_days))].filter(Boolean).join(' ')}),
    ]};
  case 'vacas': {
   const v=report.tiles;
   return {metrics:metrics([[t.cows,v.cows],[label('cows.calvings'),v.calvings_per_cow],[label('t.dim'),v.average_dim,' d'],
    [t.milkToday,v.milk_today,' L'],[days,v.open_days,' d']]),
    sections:[section(t.cows,col('cow','situation','expected','age','onFarm','calvings','dim','milkToday','openDays','ai'),
     report.results.map(row=>[name(row),situation(row.situation),date(row.expected_birth),age(row.age),age(row.on_farm),
      row.category==='Novilha'?'—':n(row.calvings),n(row.dim),n(row.milk_today,' L'),n(row.open_days,' d'),n(row.inseminations)])),
    ]};
  }
  case 'reproducao': {
   const v=report.tiles;
   return {metrics:metrics([[t.pregnancyRate,v.pregnancy_rate,'%'],[t.conception,v.conception,'%'],[t.services,v.services_per_pregnancy],
    [days,v.days_open,' d'],[t.births,v.births],[t['rp.losses'],v.losses]]),
    sections:[pairs(t.progress,Object.entries(report.progress).map(([key,value])=>[t[`progress.${key}` as keyof typeof t]??key,n(value)])),
     months(report.monthly,true),animals(t.sires,report.sires,t.unknownSire),procedures(report.procedures),
     section(t.expectedBirths,col('cow','expected','in'),report.expected_births.map(row=>[name(row),date(row.date),t.inDays.replace('{count}',n(row.days))])),
    ]};
  }
  case 'leite': {
   const v=report.tiles,r=report.reconciliation;
   const turns=['morning','afternoon',...(report.has_evening?['evening']:[])] as ('morning'|'afternoon'|'evening')[];
   return {metrics:[...metrics([[t.produced,v.produced,' L'],[t.discarded,v.discarded,' L'],[t.perCow,v.per_cow,' L'],[t.tank,v.tank,' L']]),
    [t.milked,`${n(v.milked)} / ${n(v.lactating)}`]],
    sections:[pairs(t.top,report.top.map(row=>[name(row),n(row.total,' L')])),
     pairs(t.reconciliation,Object.entries(r).map(([key,value])=>[t[`rec.${key}` as keyof typeof t]??key,n(value,' L')])),
     section(t.perCow,col('cow',...turns,'total','discard'),report.rows.map(row=>[name(row),...turns.map(turn=>n(row[turn],' L')),n(row.total,' L'),n(row.discarded,' L')]),{note:date(report.day)}),
    ]};
  }
  case 'tanque': {
   const v=report.tiles;
   const quality=tankQualityMessages[language];
   const antibiotics=(status:string)=>status==='positive'?quality.positive:status==='negative'?quality.negative:quality.not_tested;
   return {metrics:metrics([[t.tank,v.tank,' L'],[t.sold,v.sold,' L'],[t.revenue,v.revenue,'money'],
    [t.avgPrice,v.average_price,'money'],[t.deliveryDiscard,v.discarded,' L'],[t.deliveries,v.deliveries],[label('col.temperature'),v.temperature,' °C']]),
    sections:[section(label('perDelivery'),col('date','liters'),report.per_delivery.map(row=>[date(row.date),n(row.liters,' L')])),
     section(t.quality,col('date','tank','scc','tbc','fat','protein','temperature','antibiotics'),report.quality.map(row=>[
      date(row.date),row.tank,n(row.scc),n(row.tbc),n(row.fat,'%'),n(row.protein,'%'),n(row.temperature,' °C'),antibiotics(row.antibiotics),
     ]),{note:report.quality.length?undefined:t.qualityEmpty}),
     section(t.deliveries,col('date','buyer','liters','price','amount'),report.deliveries.map(row=>[
      date(row.date),row.buyer,n(row.liters,' L'),money(row.price),money(row.amount),
     ])),
    ]};
  }
  case 'alimentacao': {
   const v=report.tiles;
   return {metrics:metrics([[t.feedKg,v.kg,' kg'],[t.feedCost,v.cost,'money'],[t.costLiter,v.cost_per_liter,'money'],[t.entries,v.entries]]),
    sections:[section(t.byFeed,col('feed','quantity','amount'),report.by_feed.map(row=>[row.name,n(row.kg,' kg'),money(row.cost)])),
     section(label('whoAte'),col('destination','feeds'),report.by_target.map(row=>[row.target,row.feeds.map(feed=>`${feed.name}: ${n(feed.kg,' kg')}`).join(' · ')])),
     section(t.restock,col('feed','has','min'),report.restock.map(row=>[row.name,n(row.stock,` ${row.unit}`),n(row.minimum,` ${row.unit}`)]),
      {note:report.restock.length?undefined:t.restockNone}),
    ]};
  }
  case 'rebanho': {
   const v=report.tiles;
   return {metrics:metrics([[t.cows,v.cows],[t.heifers,v.heifers],[t.calves,v.calves],[t.bulls,v.bulls],[t.pregnant,v.pregnant]]),
    sections:[animals(t.byBatch,report.by_batch,t.noBatch),animals(t.byBreed,report.by_breed,t.noBreed,'donut'),
     section(t.allAnimals,col('identifier','name','type','breed','batch','situation'),report.results.map(row=>[
      row.identifier,row.name||'—',row.category??'—',row.breed||'—',row.batch||'—',situation(row.situation),
     ])),
    ]};
  }
  case 'medicamentos': {
   const v=report.tiles,r=report.result;
   return {metrics:metrics([[t.items,v.items],[t.stockValue,v.stock_value,'money'],[t.spent,v.spent,'money'],
    [t.purchases,v.purchases,'money'],[t.margin,v.margin,'money']]),
    sections:[pairs(t.byMedicine,report.by_medicine.map(row=>[row.name,money(row.value)])),procedures(report.procedures),
     result({revenue:r.revenue,feed:r.feed,repro:r.reproduction_medicines,margin:r.margin}),
     section(t.stock,col('medicine','stock','min','situation'),report.stock.map(row=>[row.name,n(row.stock,` ${row.unit}`),n(row.minimum,` ${row.unit}`),row.low?t.low:t.ok])),
     section(label('movements'),col('date','medicine','kind','quantity','amount'),report.movements.map(row=>[
      date(row.date),row.item,details[`mv.${row.kind}`]??row.kind,n(row.quantity,` ${row.unit}`),money(row.value),
     ])),
    ]};
  }
 }
}
