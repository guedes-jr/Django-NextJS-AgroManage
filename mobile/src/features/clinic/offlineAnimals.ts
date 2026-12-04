import type {Bundle} from '../offline/farmDownload';
import type {ClinicAnimal, ClinicQuery} from './contracts';

const PAGE_SIZE=20;
const norm=(value:string)=>value.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();

/**
 * "Exame ou tratamento" offline: the animal picker answered from the herds downloaded for offline use
 * ("Baixar fazenda"). Only active cattle animals are there, so other species need a connection.
 */
export function clinicAnimalsFromBundles(bundles:Bundle[],query:ClinicQuery){
 const seen=new Set<string>();const rows:ClinicAnimal[]=[];
 for(const bundle of bundles){
  if(!/^herd:(dairy|beef):animals$/.test(bundle.dataset))continue;
  for(const row of bundle.rows){
   const id=typeof row.id==='string'?row.id:'';const identifier=typeof row.identifier==='string'?row.identifier:'';
   const farm=typeof row.farm==='string'?row.farm:bundle.farm;const farmName=typeof row.farm_name==='string'?row.farm_name:'';
   if(!id||!identifier||seen.has(id))continue;seen.add(id);
   rows.push({id,identifier,farm,farm_name:farmName,species:'bovinos'});
  }
 }
 const search=norm(query.search);
 const results=rows
  .filter(animal=>!query.species||query.species==='bovinos')
  .filter(animal=>!query.farm||animal.farm===query.farm)
  .filter(animal=>!query.animal||animal.id===query.animal)
  .filter(animal=>!search||norm(animal.identifier).includes(search))
  .sort((a,b)=>a.identifier.localeCompare(b.identifier,undefined,{numeric:true}));
 const from=(query.page-1)*PAGE_SIZE;
 return {count:results.length,next:from+PAGE_SIZE<results.length?`offline:${query.page+1}`:null,previous:query.page>1?`offline:${query.page-1}`:null,results:results.slice(from,from+PAGE_SIZE)};
}
