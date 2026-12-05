import {useCallback,useState} from 'react';
import { colors } from '../../theme/tokens';
import {Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {organizationDay} from '../workspace/contracts';
import {workspaceMessages} from '../workspace/messages';
import {AgendaButton,Busy,styles as s} from '../agenda/ui';
import {DairyIcon,type DairyIconName} from './DairyIcon';
import {milkCalendarDate} from '../milk/contracts';
import {milkMessages} from '../milk/messages';
import {tankCapacityAlert,tankMessages} from '../milk/tankMessages';
import {tankQualityMessages} from '../milk/tankQualityMessages';
import {feedingMessages} from '../feeding/messages';
import {reproductionMessages} from './reproductionMessages';
import {dairyMessages} from './dairyMessages';
import {dairyReferenceDate} from './dairyOverviewContracts';
import {dairyReproductionMessages,fill} from './dairyReproductionMessages';
import {canReadInventory} from '../inventory/contracts';
import {inventoryMessages} from '../inventory/messages';
import {formatMilkVolume} from './milkTrendContracts';
import {cattleMessages} from './messages';
import {milkTrendMessages} from './milkTrendMessages';
import {FilterChips} from '../../components/mobile';
import {dairyDueBuckets,type DairyAlertPreference} from './dairyReproductionContracts';
import {canCreateCattle} from './contracts';
import {canReadManagements} from './managementContracts';
import {canReadReport} from '../reports/contracts';
import {dairyReportMessages} from '../reports/dairyReportMessages';
import {managementMessages} from './managementMessages';

type AlertArea='all'|'reproduction'|'health'|'production'|'tank'|'stock';
const alertAreaLabels={
 'pt-BR':{all:'Todos',filter:'Filtrar por área',reproduction:'Reprodução',health:'Sanidade',production:'Produção',tank:'Tanque',stock:'Estoque',empty:'Nenhum alerta nesta área.'},
 'pt-PT':{all:'Todos',filter:'Filtrar por área',reproduction:'Reprodução',health:'Sanidade',production:'Produção',tank:'Depósito',stock:'Stock',empty:'Sem alertas nesta área.'},
 en:{all:'All',filter:'Filter by area',reproduction:'Reproduction',health:'Animal health',production:'Production',tank:'Tank',stock:'Inventory',empty:'No alerts in this area.'},
 es:{all:'Todos',filter:'Filtrar por área',reproduction:'Reproducción',health:'Sanidad',production:'Producción',tank:'Tanque',stock:'Inventario',empty:'No hay alertas en esta área.'},
};
const dueLabels={
 'pt-BR':{overdue:'Atrasados',today:'Hoje',soon:'Nos próximos 3 dias',later:'Mais adiante'},
 'pt-PT':{overdue:'Em atraso',today:'Hoje',soon:'Nos próximos 3 dias',later:'Mais adiante'},
 en:{overdue:'Overdue',today:'Today',soon:'Next 3 days',later:'Later'},
 es:{overdue:'Vencidos',today:'Hoy',soon:'Próximos 3 días',later:'Más adelante'},
};
const alertActions={
 'pt-BR':{dismiss:'Dispensar',snooze:'Adiar até amanhã'},
 'pt-PT':{dismiss:'Dispensar',snooze:'Adiar até amanhã'},
 en:{dismiss:'Dismiss',snooze:'Snooze until tomorrow'},
 es:{dismiss:'Descartar',snooze:'Posponer hasta mañana'},
};

export function DairyOverview({onHerd,onRoutines}:{onHerd:()=>void;onRoutines:()=>void}){
 const {controller,language,state}=useAuth(),t=dairyMessages[language],w=workspaceMessages[language];
 const day=useQuery({queryKey:['dairy-day'],queryFn:async({signal})=>{const value=await controller.agendaOptions(signal);if(state.status!=='signedIn'||value.user_id!==state.session.user.id)throw Error('actor');return organizationDay(value.timezone);}});
 const {refetch}=day;
 useFocusEffect(useCallback(()=>{void refetch();},[refetch]));
 if(day.isPending)return <Busy label={w.loading}/>;
 if(day.isError||!day.data)return <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetch()}/></View>;
 return <Summary today={day.data} onHerd={onHerd} onRoutines={onRoutines} title={t.summary}/>;
}
function Summary({today,onHerd,onRoutines,title}:{today:string;onHerd:()=>void;onRoutines:()=>void;title:string}){
 const {controller,language,state}=useAuth(),t=dairyMessages[language],w=workspaceMessages[language],router=useRouter();
 const [alertArea,setAlertArea]=useState<AlertArea>('all');
 const [laterOpen,setLaterOpen]=useState(false);
 const [savingAlert,setSavingAlert]=useState(false);
 const [alertActionError,setAlertActionError]=useState(false);
 const canChangeAlerts=state.status==='signedIn'&&canCreateCattle(state.session.user);
 const alertLabels=alertAreaLabels[language];
 const showAlert=(area:AlertArea)=>alertArea==='all'||alertArea===area;
 const canSeeStock=state.status==='signedIn'&&canReadInventory(state.session.user);
 const canSeeSanitary=state.status==='signedIn'&&canReadManagements(state.session.user);
 const repro=dairyReproductionMessages[language];
 const queryClient=useQueryClient();
 const [selected,setSelected]=useState<string>(),[draft,setDraft]=useState(today),[editing,setEditing]=useState(false),[invalid,setInvalid]=useState(false);
 const date=selected??today,{width,fontScale}=useWindowDimensions(),wide=width>=600&&fontScale<1.5;
 const dailyTwoColumns=width>=360&&fontScale<1.25;
 const openMilk=()=>router.push({pathname:'/milk',params:{date}});
 const q=useQuery({queryKey:['dairy-overview',date],staleTime:0,queryFn:({signal})=>controller.dairyOverview(date,signal)}),{refetch}=q;
 const alerts=useQuery({
  queryKey:['dairy-home-pending',state.status==='signedIn'?state.session.user.id:null,language],
  enabled:state.status==='signedIn',
  queryFn:({signal})=>controller.dairyReproductionPending(signal),
 });
 const {refetch:refetchAlerts}=alerts;
 async function saveAlert(action:DairyAlertPreference['action'],animal:string,key?:string){
  const snapshotDate=alerts.data?.snapshot_date;
  if(!canChangeAlerts||savingAlert||!key||!snapshotDate)return;
  setSavingAlert(true);
  setAlertActionError(false);
  try{
   await controller.dairyAlertPreference(animal,{action,alert_key:key,snapshot_date:snapshotDate});
  }catch{
   setAlertActionError(true);
  }finally{
   await refetchAlerts();
   setSavingAlert(false);
  }
 }
 const tanks=useQuery({
  queryKey:['milk-tanks','dairy-capacity-alerts',state.status==='signedIn'?state.session.user.id:null,language],
  enabled:state.status==='signedIn',
  queryFn:({signal})=>controller.milkTanks({status:'active',page:1,atCapacity:true},signal),
 });
 const {refetch:refetchTanks}=tanks;
 const quality=tankQualityMessages[language];
 const qualityAlerts=useQuery({
  queryKey:['milk-tank-quality-list','dairy-antibiotic-alerts',state.status==='signedIn'?state.session.user.id:null,language],
  enabled:state.status==='signedIn',
  queryFn:({signal})=>controller.milkTankAntibioticAlerts(signal),
 });
 const {refetch:refetchQuality}=qualityAlerts;
 const withdrawals=useQuery({
  queryKey:['cattle','dairy','milk-withdrawal',state.status==='signedIn'?state.session.user.id:null,language,today],
  enabled:state.status==='signedIn',
  queryFn:({signal})=>controller.cattleList({production:'dairy',kind:'animals',status:'active',search:'',page:1,withdrawal:'milk'},signal),
 });
 const {refetch:refetchWithdrawals}=withdrawals;
 const sanitary=useQuery({
  queryKey:['cattle-management','dairy-sanitary-alerts',state.status==='signedIn'?state.session.user.id:null,language,today],
  enabled:canSeeSanitary,
  queryFn:({signal})=>controller.dairySanitaryAlerts(signal),
 });
 const {refetch:refetchSanitary}=sanitary;
 const cattle=cattleMessages[language];
 useFocusEffect(useCallback(()=>{void refetch();void refetchAlerts();void refetchTanks();void refetchQuality();void refetchWithdrawals();if(canSeeSanitary)void refetchSanitary();},[refetch,refetchAlerts,refetchTanks,refetchQuality,refetchWithdrawals,canSeeSanitary,refetchSanitary]));
 // Never present a failed refresh as a current snapshot.
 const data=q.isError?undefined:q.data;
 const number=(value:number|string|null|undefined,unit=false)=>value==null?'—':`${new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(Number(value))}${unit?' L':''}`;
 const productionCount=(data?.pending_cows??0)+(data?.drop_alert?1:0)+(data?.animal_drop_alerts?.count??0);
 const tankCount=tanks.isSuccess&&qualityAlerts.isSuccess?tanks.data.count+qualityAlerts.data.count:undefined;
 const alertFilters:{value:AlertArea;label:string}[]=[
  {value:'all',label:alertLabels.all},
  {value:'reproduction',label:alerts.isSuccess?`${alertLabels.reproduction} (${number(alerts.data.count)})`:alertLabels.reproduction},
  {value:'health',label:withdrawals.isSuccess&&(!canSeeSanitary||sanitary.isSuccess)?`${alertLabels.health} (${number(withdrawals.data.count+(sanitary.data?.count??0))})`:alertLabels.health},
  {value:'production',label:data?`${alertLabels.production} (${number(productionCount)})`:alertLabels.production},
  {value:'tank',label:tankCount!==undefined?`${alertLabels.tank} (${number(tankCount)})`:alertLabels.tank},
  ...(canSeeStock?[{value:'stock' as const,label:alertLabels.stock}]:[]),
 ];
 const metrics:{label:string;value:number|string|null|undefined;icon:DairyIconName;tone:string;soft:string;liters?:boolean}[]=[
  {label:t.lactating,value:data?.lactating_cows,icon:'lactation',tone:colors.primary,soft:colors.primarySoft},
  {label:t.monthlyProduction,value:data?.monthly_produced_liters,icon:'milk',tone:'#2467A3',soft:'#EAF3FA',liters:true},
  {label:t.monthlyAverage,value:data?.monthly_average_per_lactating_cow,icon:'trend',tone:colors.primary,soft:colors.primarySoft,liters:true},
  {label:t.monthlyDiscard,value:data?.monthly_discarded_liters,icon:'milk-off',tone:'#986119',soft:'#FFF4E2',liters:true},
  {label:t.totalCows,value:data?.total_cows,icon:'cow',tone:'#2467A3',soft:'#EAF3FA'},
  {label:t.dry,value:data?.non_lactating_cows,icon:'milk-off',tone:'#986119',soft:'#FFF4E2'},
  {label:t.young,value:data?.young_females,icon:'calf',tone:colors.neutral,soft:colors.neutralSurface},
  {label:t.bulls,value:data?.bulls,icon:'bull',tone:colors.primary,soft:colors.primarySoft},
 ];
 const shortcuts:{label:string;hint:string;icon:DairyIconName;open:()=>void;tone:string;soft:string}[]=[
  {label:milkMessages[language].title,hint:t.milkHint,icon:'milk',tone:colors.info,soft:colors.infoSurface,open:openMilk},
  {label:feedingMessages[language].title,hint:t.feedingHint,icon:'wheat',tone:colors.warning,soft:colors.warningSurface,open:()=>router.push({pathname:'/feeding',params:{production:'dairy'}})},
  {label:tankMessages[language].title,hint:t.tankHint,icon:'tank',tone:colors.neutral,soft:colors.neutralSurface,open:()=>router.push('/milk/tanks')},
  {label:reproductionMessages[language].title,hint:t.reproductionHint,icon:'reproduction',tone:'#7954A0',soft:'#F3EDFA',open:()=>router.push({pathname:'/cattle/[production]/reproduction',params:{production:'dairy'}})},
  {label:t.herd,hint:t.openHerd,icon:'herd',tone:colors.primary,soft:colors.primarySoft,open:onHerd},
  {label:t.routines,hint:t.managementHint,icon:'clipboard',tone:colors.primary,soft:colors.primarySoft,open:onRoutines},
  ...(state.status==='signedIn'&&canReadReport(state.session.user,'dairy')?[{
   label:dairyReportMessages[language].title,hint:dairyReportMessages[language].hint,icon:'chart' as const,tone:colors.info,soft:colors.infoSurface,
   open:()=>router.push({pathname:'/reports/[kind]',params:{kind:'dairy'}}),
  }]:[]),
 ];
 const milk=milkMessages[language];
 const dailyMetrics=[
  {label:milk.produced,value:number(data?.produced_liters,true)},
  {label:milk.milked,value:data?.milked_cows!=null&&data.expected_cows!=null ? `${number(data.milked_cows)} / ${number(data.expected_cows)}` : number(data?.milked_cows)},
  {label:milk.average.replace(/\s*\(L\)\s*$/,''),value:number(data?.average_per_milked_cow,true)},
  {label:milk.pending,value:number(data?.pending_cows)},
 ];
 return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <View style={v.dateRow}><View style={{flex:1,minWidth:160,gap:3}}><Text style={s.label}>{t.reference}</Text><Text style={s.body}>{milkCalendarDate(date,language)}</Text></View><View style={v.dateActions}><AgendaButton label={t.changeReference} selected={editing} onPress={()=>{setDraft(date);setEditing(value=>!value);setInvalid(false);}}/><Pressable accessibilityRole="button" accessibilityLabel={t.refresh} accessibilityState={{disabled:q.isFetching||alerts.isFetching||tanks.isFetching||qualityAlerts.isFetching||withdrawals.isFetching||sanitary.isFetching}} disabled={q.isFetching||alerts.isFetching||tanks.isFetching||qualityAlerts.isFetching||withdrawals.isFetching||sanitary.isFetching} onPress={()=>{void refetch();void refetchAlerts();void refetchTanks();void refetchQuality();void refetchWithdrawals();if(canSeeSanitary)void refetchSanitary();void queryClient.invalidateQueries({queryKey:['dairy-operations-stock']});}} style={v.refresh}><Text aria-hidden style={v.refreshIcon}>↻</Text></Pressable></View></View>
  {editing&&<View style={s.card}><Text style={s.label}>{milkMessages[language].date}</Text><TextInput style={s.input} accessibilityLabel={t.reference} value={draft} onChangeText={setDraft} maxLength={10} autoCapitalize="none"/>{invalid&&<Text accessibilityRole="alert" style={s.error}>{t.referenceError}</Text>}<AgendaButton label={t.applyReference} onPress={()=>{const value=dairyReferenceDate(draft,today);if(!value){setInvalid(true);return;}setSelected(value);setInvalid(false);setEditing(false);}}/></View>}
  <View style={v.panel}>
   <Text accessibilityRole="header" style={v.title}>{milk.summary}</Text>
   {q.isFetching&&<Busy label={w.loading}/>}
   {q.isError&&<View style={{gap:8}}><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetch()}/></View>}
   <View style={v.grid}>{dailyMetrics.map(({label,value})=>(
    <View key={label} style={[v.metric,dailyTwoColumns&&v.half]}>
     <View style={v.metricCopy}><Text style={v.value}>{value}</Text><Text style={v.label}>{label}</Text></View>
    </View>
   ))}</View>
   {data?.discarded_liters!=null&&<Text style={s.muted}>{milk.discarded.replace(/\s*\(L\)\s*$/,'')} · {number(data.discarded_liters,true)}</Text>}
   {data?.aggregate_mode&&<Text style={s.muted}>{milk.aggregate}</Text>}
   {data?.milked_cows===0&&<Text style={s.muted}>{t.noMilk}</Text>}
   <AgendaButton label={t.openMilk} onPress={openMilk}/>
  </View>
  <View style={v.panel}><Text style={v.eyebrow}>{t.overview}</Text><Text accessibilityRole="header" style={v.title}>{title}</Text>
   <View style={v.grid}>{metrics.map(metric=><View key={metric.label} accessible accessibilityLabel={`${metric.label}: ${q.isPending?w.loading:number(metric.value,metric.liters)}`} style={[v.metric,wide&&v.half]}><View style={[v.metricIcon,{backgroundColor:metric.soft}]}><DairyIcon name={metric.icon} color={metric.tone} size={24}/></View><View style={v.metricCopy}><Text style={v.value}>{number(metric.value,metric.liters)}</Text><Text style={v.label}>{metric.label}</Text></View></View>)}</View>
  </View>
  <Text style={s.muted}>{t.monthlyScope}</Text><Text style={s.muted}>{t.herdScope}{data?` ${milkCalendarDate(data.herd_as_of,language)}.`:''}</Text>
  <View style={{gap:10}}><Text accessibilityRole="header" style={v.title}>{t.operationsTitle}</Text><View style={v.grid}>{shortcuts.map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={`${item.label}. ${item.hint}`} onPress={item.open} style={({pressed})=>[v.shortcut,wide&&v.half,pressed&&{opacity:0.65}]}><View style={[v.metricIcon,{backgroundColor:item.soft}]}><DairyIcon name={item.icon} color={item.tone} size={23}/></View><View style={v.metricCopy}><Text style={v.shortcutTitle}>{item.label}</Text><Text style={s.muted}>{item.hint}</Text></View><DairyIcon name="arrow" size={18}/></Pressable>)}</View></View>
  <View style={v.panel}>
   <Text accessibilityRole="header" style={v.title}>{repro.alerts}</Text>
   <FilterChips label={alertLabels.filter} value={alertArea} onChange={setAlertArea} options={alertFilters}/>
   {((alertArea==='production'&&q.isPending)||(alertArea==='tank'&&(tanks.isPending||qualityAlerts.isPending))||(alertArea==='health'&&withdrawals.isPending))&&<Busy label={w.loading}/>}
   {alertArea==='production'&&q.isError&&<View><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetch()}/></View>}
   {((alertArea==='production'&&!!data&&productionCount===0)||(alertArea==='tank'&&tankCount===0)||(alertArea==='health'&&withdrawals.isSuccess&&withdrawals.data.count===0&&(!canSeeSanitary||sanitary.data?.count===0)))&&<Text style={s.muted}>{alertLabels.empty}</Text>}
   {showAlert('production')&&!!data?.pending_cows&&<View style={s.card}>
    <Text style={v.shortcutTitle}>{milk.title} · {milk.pending}</Text>
    <Text style={s.muted}>{milkCalendarDate(date,language)} · {number(data.pending_cows)}</Text>
    <AgendaButton label={milk.pendingEntry} onPress={()=>router.push({pathname:'/milk',params:{date,pending:'1'}})}/>
   </View>}
   {showAlert('production')&&data?.drop_alert&&<View style={s.card}>
    <Text style={v.shortcutTitle}>{milkTrendMessages[language].alert} · {new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(data.drop_alert.drop_percent)}%</Text>
    <Text style={s.muted}>{milkCalendarDate(data.drop_alert.previous_date,language)} → {milkCalendarDate(data.drop_alert.date,language)}</Text>
    <Text style={s.muted}>{milkTrendMessages[language].alertNote}</Text>
    <AgendaButton label={milkTrendMessages[language].title} onPress={()=>{
     if(data.drop_alert)router.push({pathname:'/cattle/[production]/milk-trends',params:{production:'dairy',day:data.drop_alert.date}});
    }}/>
   </View>}
   {showAlert('production')&&!!data?.animal_drop_alerts?.count&&<View style={s.card}>
    <Text accessibilityRole="header" style={v.shortcutTitle}>{milkTrendMessages[language].alert} · {cattle.animals} ({number(data.animal_drop_alerts.count)})</Text>
    {data.animal_drop_alerts.results.map(row=>(
     <Pressable key={row.animal} accessibilityRole="link" style={v.stockItem} onPress={()=>router.push({pathname:'/cattle/[production]/milk-trends',params:{production:'dairy',day:row.date,animal:row.animal}})}>
      <Text style={v.shortcutTitle}>{row.identifier}{row.name?` · ${row.name}`:''} · −{new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(row.drop_percent)}%</Text>
      <Text style={s.muted}>{row.farm_name} · {milkCalendarDate(row.previous_date,language)} → {milkCalendarDate(row.date,language)}</Text>
     </Pressable>
    ))}
   </View>}
   {showAlert('reproduction')&&<>
   {alertActionError&&<Text accessibilityRole="alert" style={s.error}>{w.error}</Text>}
   <Text accessibilityRole="header" style={v.shortcutTitle}>{reproductionMessages[language].title}</Text>
   {alerts.isPending?<Busy label={w.loading}/>:alerts.isError?
    <View><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetchAlerts()}/></View>:
    alerts.data.count===0?<Text style={s.muted}>{repro.noAlerts}</Text>:<>
     <Text style={s.muted}>{fill(repro.animals,{count:alerts.data.count})}</Text>
     {dairyDueBuckets.map(bucket=>{
      const rows=alerts.data.results.filter(row=>{
       if(row.due_bucket)return row.due_bucket===bucket;
       const days=row.next_step?(Date.parse(row.next_step.date)-Date.parse(today))/86400000:Infinity;
       return (row.next_step?.overdue?'overdue':days===0?'today':days<=3?'soon':'later')===bucket;
      });
      if(!rows.length)return null;
      const label=`${dueLabels[language][bucket]} (${number(alerts.data.due_counts?.[bucket]??rows.length)})`;
      return <View key={bucket} style={{gap:6}}>
       {bucket==='later'?
        <Pressable accessibilityRole="button" accessibilityState={{expanded:laterOpen}} onPress={()=>setLaterOpen(value=>!value)} style={{minHeight:44,paddingHorizontal:10,flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:colors.primarySoft,borderRadius:8}}>
         <Text style={[v.shortcutTitle,{flex:1}]}>{label}</Text>
         <Text aria-hidden style={s.muted}>{laterOpen?'▾':'▸'}</Text>
        </Pressable>:
        <Text accessibilityRole="header" style={[v.shortcutTitle,{padding:8,borderRadius:8,backgroundColor:bucket==='today'?colors.warningSurface:colors.primarySoft},bucket==='overdue'&&s.error]}>{label}</Text>}
       {(bucket!=='later'||laterOpen)&&rows.map(row=><View key={row.id} style={s.card}>
        <Text style={v.shortcutTitle}>{row.identifier}{row.name?` · ${row.name}`:''}</Text>
        <Text style={s.muted}>{row.farm_name}{row.next_step?` · ${repro.step[row.next_step.kind]}${row.next_step.title?` · ${row.next_step.title}`:''}`:''}</Text>
        {row.next_step&&<Text style={row.next_step.overdue?s.error:s.muted}>{milkCalendarDate(row.next_step.date,language)}</Text>}
        <AgendaButton label={reproductionMessages[language].detail} onPress={()=>router.push({
         pathname:'/cattle/[production]/reproduction-detail',
         params:{production:'dairy',id:row.id,farm:row.farm},
        })}/>
        {canChangeAlerts&&row.alert_key&&alerts.data.snapshot_date&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
         <AgendaButton label={alertActions[language].snooze} disabled={savingAlert} onPress={()=>void saveAlert('snooze',row.id,row.alert_key)}/>
         <AgendaButton label={alertActions[language].dismiss} disabled={savingAlert} onPress={()=>void saveAlert('dismiss',row.id,row.alert_key)}/>
        </View>}
       </View>)}
      </View>;
     })}
    </>}
   <AgendaButton label={reproductionMessages[language].title} onPress={()=>router.push({pathname:'/cattle/[production]/reproduction',params:{production:'dairy',pending:'1'}})}/>
   </>}
   {showAlert('tank')&&(tanks.isError||!!tanks.data?.count)&&<View style={s.card}>
    <Text accessibilityRole="header" style={v.shortcutTitle}>{tankCapacityAlert[language]}{!tanks.isError&&tanks.data?` (${number(tanks.data.count)})`:''}</Text>
    {tanks.isError?<><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetchTanks()}/></>:
     tanks.data?.results.slice(0,5).map(tank=>(
      <Pressable key={tank.id} accessibilityRole="link" style={v.stockItem} onPress={()=>router.push({pathname:'/milk/tank',params:{id:tank.id,farm:tank.farm}})}>
       <Text style={v.shortcutTitle}>{tank.name}</Text>
       <Text style={s.muted}>{tank.farm_name} · {formatMilkVolume(tank.balance_liters,language)} / {formatMilkVolume(tank.capacity_liters,language)} L</Text>
      </Pressable>
     ))}
    {!tanks.isError&&(tanks.data?.count??0)>5&&<AgendaButton label={tankMessages[language].open} onPress={()=>router.push('/milk/tanks')}/>}
   </View>}
   {showAlert('tank')&&(qualityAlerts.isError||!!qualityAlerts.data?.count)&&<View style={s.card}>
    <Text accessibilityRole="header" style={v.shortcutTitle}>{quality.antibiotics} · <Text style={s.error}>{quality.positive}</Text>{!qualityAlerts.isError&&qualityAlerts.data?` (${number(qualityAlerts.data.count)})`:''}</Text>
    {qualityAlerts.isError?<><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetchQuality()}/></>:
     qualityAlerts.data?.results.map(row=>(
      <Pressable key={row.id} accessibilityRole="link" style={v.stockItem} onPress={()=>router.push({pathname:'/milk/tank-quality',params:{id:row.id,tank:row.tank,farm:row.farm}})}>
       <Text style={v.shortcutTitle}>{row.tank_name}</Text>
       <Text style={s.muted}>{row.farm_name} · {milkCalendarDate(row.date,language)}{row.sample?` · ${row.sample}`:''}</Text>
      </Pressable>
     ))}
    {!qualityAlerts.isError&&qualityAlerts.data?.next&&<AgendaButton label={tankMessages[language].open} onPress={()=>router.push('/milk/tanks')}/>}
   </View>}
   {showAlert('health')&&(withdrawals.isError||!!withdrawals.data?.count)&&<View style={s.card}>
    <Text accessibilityRole="header" style={v.shortcutTitle}>{cattle.milkWithdrawalFilter}{!withdrawals.isError&&withdrawals.data?` (${number(withdrawals.data.count)})`:''}</Text>
    {withdrawals.isError?<><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetchWithdrawals()}/></>:
     withdrawals.data?.results.slice(0,5).map(row=>'milk_withdrawal_until' in row&&row.milk_withdrawal_until&&(
      <Pressable key={row.id} accessibilityRole="link" style={v.stockItem} onPress={()=>router.push({pathname:'/cattle/[production]/[id]',params:{production:'dairy',id:row.id,kind:'animals',farm:row.farm}})}>
       <Text style={v.shortcutTitle}>{row.identifier}{row.name?` · ${row.name}`:''}</Text>
       <Text style={s.muted}>{row.farm_name} · {milkCalendarDate(row.milk_withdrawal_until,language)}</Text>
      </Pressable>
     ))}
    {!withdrawals.isError&&(withdrawals.data?.count??0)>5&&<AgendaButton label={t.herd} onPress={()=>router.push({pathname:'/cattle/[production]',params:{production:'dairy',withdrawal:'milk'}})}/>}
   </View>}
   {showAlert('health')&&canSeeSanitary&&(sanitary.isError||!!sanitary.data?.count)&&<View style={s.card}>
    <Text accessibilityRole="header" style={v.shortcutTitle}>{managementMessages[language].followUp}</Text>
    {sanitary.isError?<><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetchSanitary()}/></>:
     sanitary.data?.results.map(row=>(
      <Pressable key={row.id} accessibilityRole="link" style={v.stockItem} onPress={()=>router.push({pathname:'/cattle/[production]/management-detail',params:{production:'dairy',id:row.source_id,farm:row.farm}})}>
       <Text style={v.shortcutTitle}>{row.title}</Text>
       <Text style={row.period==='overdue'?s.error:s.muted}>{row.farm_name} · {milkCalendarDate(row.date,language)}</Text>
      </Pressable>
     ))}
    {(sanitary.data?.count??0)>5&&<AgendaButton label={managementMessages[language].title} onPress={()=>router.push({pathname:'/cattle/[production]/managements',params:{production:'dairy'}})}/>}
   </View>}
   {showAlert('stock')&&canSeeStock&&state.status==='signedIn'&&<DairyStockAlerts actor={state.session.user.id}/>}
  </View>
  {data&&<Text style={s.muted}>{t.updated} {new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit'}).format(q.dataUpdatedAt)}</Text>}
 </ScrollView>;
}

function DairyStockAlerts({actor}:{actor:string}){
 const {controller,language}=useAuth(),router=useRouter();
 const inventory=inventoryMessages[language],w=workspaceMessages[language];
 const stock=useQuery({
  queryKey:['dairy-operations-stock',actor,language],
  queryFn:({signal})=>controller.dairyReproductionStockAlerts(signal,'dairy-operations'),
 });
 const {refetch}=stock;
 useFocusEffect(useCallback(()=>{void refetch();},[refetch]));
 const format=new Intl.NumberFormat(language,{maximumFractionDigits:2});
 return <View style={s.card}>
  <Text accessibilityRole="header" style={v.shortcutTitle}>{inventory.title} · {inventory.low}{stock.data&&!stock.isError?` (${format.format(stock.data.count)})`:''}</Text>
  {stock.isPending?<Busy label={w.loading}/>:stock.isError?
   <><Text accessibilityRole="alert" style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void refetch()}/></>:
   stock.data.count===0?<Text style={s.muted}>{inventory.normal}</Text>:stock.data.results.map(item=>(
    <Pressable accessibilityRole="link" key={item.id} style={v.stockItem} onPress={()=>router.push({pathname:'/inventory/[id]',params:{id:item.id,kind:'items'}})}>
     <Text style={v.shortcutTitle}>{item.nome}</Text>
     <Text style={s.muted}>{format.format(item.estoque_atual)} / {format.format(item.estoque_minimo)} {item.unidade_display}</Text>
    </Pressable>
   ))}
  <AgendaButton label={inventory.title} onPress={()=>router.push('/inventory')}/>
 </View>;
}
const v=StyleSheet.create({dateRow:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},dateActions:{flexDirection:'row',alignItems:'center',gap:8},refresh:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:colors.border},refreshIcon:{fontSize:26,color:colors.primary},panel:{backgroundColor:colors.surface,borderRadius:16,borderWidth:1,borderColor:colors.borderSoft,padding:12,gap:12},eyebrow:{fontSize:12,fontWeight:'700',color:colors.muted,textTransform:'uppercase'},title:{fontSize:19,fontWeight:'800',color:colors.forest},grid:{flexDirection:'row',flexWrap:'wrap',gap:10},metric:{width:'100%',flexDirection:'row',alignItems:'center',gap:12,padding:12,borderWidth:1,borderColor:colors.borderSoft,borderRadius:12,backgroundColor:colors.background},half:{width:'48%',flexGrow:1},metricIcon:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},metricCopy:{flex:1,minWidth:0,gap:4},value:{fontSize:25,fontWeight:'800',color:colors.forest,flexShrink:1},label:{fontSize:13,fontWeight:'600',color:colors.muted},shortcut:{width:'100%',minHeight:88,flexDirection:'row',alignItems:'center',gap:10,padding:12,borderWidth:1,borderColor:colors.borderSoft,borderRadius:14,backgroundColor:colors.surface},shortcutTitle:{fontSize:15,fontWeight:'700',color:colors.forest},stockItem:{minHeight:44,justifyContent:'center',gap:3},notice:{padding:12,gap:10,backgroundColor:colors.soft,borderRadius:12}});
