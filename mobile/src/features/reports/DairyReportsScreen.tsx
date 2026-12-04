import {useRef,useState} from 'react';
import {useRouter} from 'expo-router';
import {RefreshControl,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import Svg,{Circle} from 'react-native-svg';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {BottomSheet,EmptyState,ErrorState,FilterChips,InfoList,MetricGrid,Notice,ScreenIntro,SearchBar,SectionLabel,SheetOption,SkeletonList,mobileStyles as ms} from '../../components/mobile';
import {shareReportFile} from '../../services/files/reportFiles';
import {colors} from '../../theme/tokens';
import {AgendaButton,FormField,styles as s} from '../agenda/ui';
import {useAuth} from '../auth/AuthProvider';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {workspaceMessages} from '../workspace/messages';
import {canWriteDairyCosts,dairyCostsSchema,dairyCowFilters,dairyCowOrders,dairyReportPeriods,dairyReportTabs,type DairyCosts,type DairyReportPeriod,type DairyReportQuery,type DairyReportTab} from './contracts';
import {dairyReportContent,type ReportSection} from './dairyReportContent';
import {dairyReportCsv,dairyReportHtml} from './dairyReportExport';
import {dairyReportDetails,dairyReportMessages,type DairyReportCopy} from './dairyReportMessages';

export function DairyReportsContent() {
 const {controller,language,state} = useAuth();
 const router=useRouter();
 const {farm:workspaceFarm} = useWorkspace();
 const t=dairyReportMessages[language], w=workspaceMessages[language], labels=dairyReportDetails[language];
 const [farm,setFarm]=useState(workspaceFarm);
 const [farmPicker,setFarmPicker]=useState(false);
 const [farmPage,setFarmPage]=useState(1);
 const [tab,setTab]=useState<DairyReportTab>('resumo');
 const [period,setPeriod]=useState<DairyReportPeriod>('90');
 const [page,setPage]=useState(1);
 const [search,setSearch]=useState('');
 const [filter,setFilter]=useState<(typeof dairyCowFilters)[number]>('all');
 const [order,setOrder]=useState<(typeof dairyCowOrders)[number]>('name');
 const [exporting,setExporting]=useState(false);
 const [exportError,setExportError]=useState('');
 const shareLock=useRef(false);
 const list=tab==='vacas'||tab==='rebanho';
 const filters:DairyReportQuery={
  period,farm:farm?.id,...(list?{search,page}:{}),...(tab==='vacas'?{filter,order}:{}),
 };
 const query=useQuery({
  queryKey:['dairy-report',tab,language,filters],queryFn:({signal})=>controller.dairyReport(tab,filters,signal),
 });
 const farms=useQuery({
  queryKey:['dairy-report-farms',language,farmPage],enabled:farmPicker,queryFn:({signal})=>controller.farms(farmPage,signal),
 });
 const report=query.isError?undefined:query.data;
 const content=report?dairyReportContent(report,language):undefined;
 const header=report?.header;
 const scope=farm?t.farmScope.replace('{farm}',farm.name):t.allFarms;
 const canWrite=state.status==='signedIn'&&canWriteDairyCosts(state.session.user);
 const n=(value:number|string|null|undefined)=>value==null?'—':new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(value));
 function changeTab(next:DairyReportTab) {
  setTab(next);setPage(1);setSearch('');setExportError('');
 }
 async function exportReport(format:'pdf'|'csv') {
  if(!content||!report||query.isFetching||shareLock.current) return;
  shareLock.current=true;
  setExporting(true);setExportError('');
  try {
   const formatDate=(date:string|null)=>date?new Intl.DateTimeFormat(language,{dateStyle:'short',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)):'';
   const end=formatDate(report.header.period.end);
   const start=formatDate(report.header.period.start);
   const dateRange=[start,end].filter(Boolean).join(' – ');
   const doc={
    title:`${t.title} · ${t[`tab.${tab}`]}`,
    scope:[scope,t[`period.${period}`],dateRange,
     ...(list?[`${w.page} ${page}`,search,...(tab==='vacas'?[t[`filter.${filter}`],labels[`order.${order}`]]:[])]:[]),
    ].filter(Boolean).join(' · '),
    content,
   };
   await shareReportFile(`relatorio-leiteira-${tab}`,format==='pdf'?dairyReportHtml(doc):dairyReportCsv(doc),format);
  } catch {setExportError(w.error);}
  finally {shareLock.current=false;setExporting(false);}
 }
 return <ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled"
  refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={()=>void query.refetch()} tintColor={colors.primary}/>}>
  <ScreenIntro title={t.title} subtitle={t.hint}/>
  <View style={s.row}>
   <AgendaButton label={scope} onPress={()=>{setFarmPage(1);setFarmPicker(true);}}/>
   <AgendaButton label="PDF" accessibilityLabel={labels.exportPdf??"PDF"} busy={exporting} disabled={!content||exporting||query.isFetching} onPress={()=>void exportReport('pdf')}/>
   <AgendaButton label={labels.excel??"CSV"} disabled={!content||exporting||query.isFetching} onPress={()=>void exportReport('csv')}/>
  </View>
  {!!exportError&&<Notice text={exportError} tone="danger"/>}
  <MetricGrid columns={2} items={[
   {label:t.animals,value:n(header?.animals)},{label:t.lactating,value:n(header?.lactating)},
   {label:t.pregnant,value:n(header?.pregnant)},
   {label:t.pregnancyRate,value:header?.pregnancy_rate==null?'—':`${n(header.pregnancy_rate)}%`},
  ]}/>
  <FilterChips label={t.tabs} value={tab} options={dairyReportTabs.map(value=>({value,label:t[`tab.${value}`]}))} onChange={changeTab}/>
  <FilterChips label={t.period} value={period} options={dairyReportPeriods.map(value=>({value,label:t[`period.${value}`]}))} onChange={value=>{setPeriod(value);setPage(1);}}/>
  {list&&<SearchBar key={tab} value={search} onChange={value=>{setSearch(value.slice(0,100));setPage(1);}} placeholder={t.search} language={language}/>}
  {tab==='vacas'&&<>
   <FilterChips label={labels['col.situation']} value={filter} options={dairyCowFilters.map(value=>({value,label:t[`filter.${value}`]}))} onChange={value=>{setFilter(value);setPage(1);}}/>
   <FilterChips label={labels['cows.order']} value={order} options={dairyCowOrders.map(value=>({value,label:labels[`order.${value}`]??value}))} onChange={value=>{setOrder(value);setPage(1);}}/>
  </>}
  {query.isPending?<SkeletonList/>:!report||!content?<ErrorState message={w.error} language={language} onRetry={()=>void query.refetch()}/>:<>
   {report.tab==='custo'&&<CostsEditor key={farm?.id??'all'} farm={farm?.id??null}
    initial={report.monthly_costs} t={t} scope={scope} writable={canWrite} />}
   <MetricGrid columns={2} items={content.metrics.map(([label,value])=>({label,value}))}/>
   {content.sections.map((section,index)=><ReportPanel key={`${section.title}:${index}`} section={section} empty={t.noData}/>)}
   {report.tab==='resumo'&&report.attention.overdue>0&&<AgendaButton label={t['tab.reproducao']} onPress={()=>
    router.push({pathname:'/cattle/[production]/reproduction',params:{production:'dairy',pending:'1',...(farm?{farm:farm.id}:{})}})}/>}
   {(report.tab==='vacas'||report.tab==='rebanho')&&<View style={s.row}>
    <Text style={styles.note}>{t.count.replace('{count}',n(report.count))} · {w.page} {report.page}</Text>
    <AgendaButton label={t.previous} disabled={page<=1||query.isFetching} onPress={()=>setPage(current=>current-1)}/>
    <AgendaButton label={t.next} disabled={!report.next||query.isFetching} onPress={()=>setPage(current=>current+1)}/>
   </View>}
  </>}
  <BottomSheet visible={farmPicker} title={t.allFarms} onClose={()=>setFarmPicker(false)} language={language}>
   <SheetOption label={t.allFarms} selected={!farm} onPress={()=>{setFarm(null);setPage(1);setFarmPicker(false);}}/>
   {farms.isPending?<SkeletonList rows={2}/>:farms.isError?<ErrorState message={w.error} language={language} onRetry={()=>void farms.refetch()}/>:<>
    {farms.data.results.map(row=><SheetOption key={row.id} label={row.name} selected={farm?.id===row.id}
      onPress={()=>{setFarm(row);setPage(1);setFarmPicker(false);}}/>)}
    {(farms.data.next||farmPage>1)&&<View style={s.row}>
     <AgendaButton label={t.previous} disabled={farmPage<=1||farms.isFetching} onPress={()=>setFarmPage(current=>current-1)}/>
     <AgendaButton label={t.next} disabled={!farms.data.next||farms.isFetching} onPress={()=>setFarmPage(current=>current+1)}/>
    </View>}
   </>}
  </BottomSheet>
 </ScrollView>;
}

const costFields=['labor','energy','veterinary','maintenance','other'] as const;
function CostsEditor({farm,initial,t,scope,writable}:{farm:string|null;initial:DairyCosts;t:DairyReportCopy;scope:string;writable:boolean}) {
 const {controller,language}=useAuth(), client=useQueryClient();
 const [values,setValues]=useState(initial);
 const [state,setState]=useState<'idle'|'saving'|'saved'|'error'>('idle');
 const lock=useRef(false);
 const parsed=dairyCostsSchema.safeParse(values);
 async function save() {
  if(lock.current||!writable||!parsed.success)return;
  lock.current=true;setState('saving');
  try {
   const updated=await controller.saveDairyCosts(farm,parsed.data);
   setValues(updated);setState('saved');
   await client.invalidateQueries({queryKey:['dairy-report']});
  } catch {setState('error');}
  finally {lock.current=false;}
 }
 return <View style={styles.panel}>
  <SectionLabel title={t.costOther}/>
  <Text style={styles.note}>{t.costHint} {scope}</Text>
  {costFields.map(field=><FormField key={field} label={t[`cost.${field}`]} unit="R$">
   <TextInput accessibilityLabel={t[`cost.${field}`]} keyboardType="decimal-pad" maxLength={13} style={s.fieldControl}
    editable={writable&&state!=='saving'} value={values[field]} onChangeText={value=>{setState('idle');setValues(current=>({...current,[field]:value}));}}/>
  </FormField>)}
  {writable&&<AgendaButton variant="primary" label={t.saveCosts} busy={state==='saving'} disabled={!parsed.success||state==='saving'} onPress={()=>void save()}/>}
  {!parsed.success&&<Notice tone="warning" text={t.invalidCosts}/>}
  {state==='error'&&<Notice tone="danger" text={workspaceMessages[language].error}/>}
  {state==='saved'&&<Notice tone="success" text={t.savedCosts}/>}
 </View>;
}

const palette=[colors.primary,colors.info,'#7752a2','#b47925','#b44850','#108481'];
function ReportPanel({section,empty}:{section:ReportSection;empty:string}) {
 return <View style={styles.panel}>
  <SectionLabel title={section.title}/>
  {!!section.chart&&<ReportChart section={section}/>}
  {section.columns.length===2?<InfoList rows={section.rows.map(([label,value])=>[label??'—',value])}/>:
   section.rows.map(([title,...values],index)=><View key={index} style={styles.entry}>
    <Text style={s.heading}>{title}</Text>
    <InfoList rows={values.map((value,position)=>[section.columns[position+1]??'—',value])}/>
   </View>)}
  {!!section.note&&<Text style={styles.note}>{section.note}</Text>}
  {!section.rows.length&&!section.note&&<EmptyState title={empty}/>}
 </View>;
}

function ReportChart({section}:{section:ReportSection}) {
 const chart=section.chart;
 if(!chart)return null;
 if(chart.type==='donut') {
  const counts=chart.values.map(([count])=>count??0), total=counts.reduce((sum,value)=>sum+value,0);
  if(!total)return null;
  const circumference=2*Math.PI*33;
  const arcs=counts.reduce<{count:number;offset:number;color:string}[]>((values,count,index)=>{
   const previous=values.at(-1);
   values.push({count,offset:previous?previous.offset+previous.count:0,color:palette[index%palette.length]??colors.primary});
   return values;
  },[]);
  return <>
   <Svg width={90} height={90} viewBox="0 0 90 90" style={styles.donut} aria-hidden>
    {arcs.filter(arc=>arc.count>0).map(arc=><Circle key={arc.offset} cx={45} cy={45} r={33} fill="none" stroke={arc.color} strokeWidth={13}
      strokeDasharray={[arc.count/total*circumference,circumference]} strokeDashoffset={-arc.offset/total*circumference} rotation={-90} origin="45,45"/>)}
   </Svg>
   <View style={s.row}>{section.rows.map(([name],index)=><View style={styles.legend} key={index}>
    <View style={[styles.dot,{backgroundColor:palette[index%palette.length]}]}/><Text style={styles.note}>{name}</Text>
   </View>)}</View>
  </>;
 }
 const max=Math.max(0,...chart.values.flat());
 if(!max)return null;
 return <View style={styles.chart}>
  <View style={s.row}>{section.columns.slice(1).map((label,index)=><View style={styles.legend} key={label}>
   <View style={[styles.dot,{backgroundColor:palette[index]}]}/><Text style={styles.note}>{label}</Text>
  </View>)}</View>
  <View style={styles.columns} aria-hidden>{chart.values.map((values,index)=><View key={index} style={styles.month}>
   <View style={styles.bars}>{values.map((value,series)=><View key={series} style={[styles.bar,{height:(value/max)*56,backgroundColor:palette[series]}]}/>)}</View>
   <Text numberOfLines={1} style={styles.monthLabel}>{section.rows[index]?.[0]}</Text>
  </View>)}</View>
 </View>;
}
const styles=StyleSheet.create({
 panel:{backgroundColor:colors.surface,padding:12,borderRadius:12,borderWidth:1,borderColor:colors.borderSoft,gap:8},
 entry:{gap:5,paddingTop:8,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.divider},
 note:{color:colors.muted,fontSize:13},donut:{alignSelf:'center'},
 dot:{width:8,height:8,borderRadius:4},legend:{flexDirection:'row',alignItems:'center',gap:4},
 chart:{gap:8},columns:{flexDirection:'row',justifyContent:'space-around',gap:4},month:{flex:1,alignItems:'center',minWidth:0},
 bars:{height:56,flexDirection:'row',alignItems:'flex-end',gap:2},bar:{width:7,borderRadius:2},monthLabel:{fontSize:10,color:colors.muted},
});
