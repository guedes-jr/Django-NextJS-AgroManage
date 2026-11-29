import {useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,Busy,styles as s} from '../agenda/ui';
import {AgendaFormShell as AgendaShell} from '../workspace/AppShell';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {workspaceMessages} from '../workspace/messages';
import {canReadWeeklySummary,plannedDate} from './weeklySummaryContracts';
import {weeklySummaryMessages} from './weeklySummaryMessages';

/** What changed in the last complete week and what is pending, for the selected farm or all farms. */
export function WeeklySummaryScreen(){
 const {state,controller,language}=useAuth();const {farm}=useWorkspace();const router=useRouter();
 const t=weeklySummaryMessages[language],w=workspaceMessages[language];
 const allowed=state.status==='signedIn'&&canReadWeeklySummary(state.session.user.access.role);
 const q=useQuery({queryKey:['weekly-summary',farm?.id??null],enabled:allowed,queryFn:({signal})=>controller.weeklySummary(farm?.id,signal)});
 const [planning,setPlanning]=useState(false);const [planError,setPlanError]=useState('');
 // Planned purchase of a low-stock item; the next purchase/entry movement closes it on the server.
 const plan=async(item:string,date:string|null)=>{setPlanning(true);setPlanError('');try{await controller.planPurchase(item,date);await q.refetch();}catch{setPlanError(t.planFailed);}finally{setPlanning(false);}};
 const back=()=>router.canGoBack()?router.back():router.replace('/');
 const day=(v:string)=>new Date(`${v}T12:00:00`).toLocaleDateString(language);
 const num=(v:string)=>new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(v));
 const change=(v:number|null)=>v==null?'—':`${v>0?'+':''}${new Intl.NumberFormat(language).format(v)}%`;
 const section=(title:string,rows:string[])=><View style={[s.card,{gap:4}]}><Text style={s.title} accessibilityRole="header">{title}</Text>{rows.length?rows.map(row=><Text key={row} style={[s.body,{fontVariant:['tabular-nums']}]}>{row}</Text>):<Text style={s.muted}>{t.empty}</Text>}</View>;
 if(!allowed)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.body}>{t.noAccess}</Text></View></AgendaShell>;
 const d=q.data;
 return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><ScrollView contentContainerStyle={s.content}>
  <Text style={s.muted}>{farm?.name??t.allFarms}</Text>
  {q.isPending&&<Busy label={t.loading}/>}
  {q.isError&&!d&&<View style={{gap:8}}><Text style={s.error} accessibilityRole="alert">{t.failed}</Text><AgendaButton label={t.retry} onPress={()=>void q.refetch()}/></View>}
  {d&&<>
   <Text style={[s.muted,{fontVariant:['tabular-nums']}]}>{day(d.period.start)} – {day(d.period.end)} · {t.versus} {day(d.period.previous_start)} – {day(d.period.previous_end)}</Text>
   {d.notices.map(notice=><Text key={notice} style={s.muted}>{notice}</Text>)}
   {section(t.production,d.production.map(row=>`${row.activity==='crops'?t.crops:row.activity==='swine'?t.swine:t.milk}: ${num(row.current)} ${row.unit} · ${change(row.change_percent)}`))}
   {section(t.consumption,d.consumption.map(row=>`${row.name}: ${num(row.current)} ${row.unit} · ${change(row.change_percent)}`))}
   {section(`${t.occurrences} · ${d.occurrences.open} ${t.open_} · ${d.occurrences.new} ${t.new_}`,d.occurrences.items.map(row=>`${day(row.date)} · ${row.description}${row.responsible?` · ${row.responsible}`:''}`))}
   <View style={[s.card,{gap:6}]}><Text style={s.title} accessibilityRole="header">{t.purchases}</Text>
    {d.purchases.low_stock.map(row=><View key={row.id} style={{gap:4}}>
     <Text style={[s.body,{fontVariant:['tabular-nums']}]}>{row.name}: {num(row.balance)} / {num(row.minimum)} {row.unit}</Text>
     {row.planned_purchase?<View style={{gap:4}}><Text style={[s.muted,{fontVariant:['tabular-nums']}]}>{t.plannedFor} {day(row.planned_purchase.expected_date)}</Text><AgendaButton label={t.cancelPlan} disabled={planning} onPress={()=>void plan(row.id,null)}/></View>
      :<View style={s.row}>{[3,7,15].map(days=><AgendaButton key={days} label={`${t.plan} · ${t.inDays.replace('{days}',String(days))}`} disabled={planning} onPress={()=>void plan(row.id,plannedDate(days))}/>)}</View>}
    </View>)}
    {d.purchases.payables.map(row=><Text key={row.id} style={[s.body,{fontVariant:['tabular-nums']}]}>{`${day(row.due_date)} · ${row.description} · ${new Intl.NumberFormat(language,{style:'currency',currency:'BRL'}).format(Number(row.amount))}`}</Text>)}
    {!d.purchases.low_stock.length&&!d.purchases.payables.length&&<Text style={s.muted}>{t.empty}</Text>}
    {!!planError&&<Text style={s.error} accessibilityRole="alert">{planError}</Text>}
   </View>
   {section(`${t.overdue} · ${d.overdue_tasks.total}`,d.overdue_tasks.items.map(row=>`${day(row.due_date)} · ${row.title}${row.responsible?` · ${row.responsible}`:''}`))}
   {d.overdue_tasks.total>0&&<AgendaButton label={t.agenda} onPress={()=>router.push('/agenda')}/>}
  </>}
 </ScrollView></AgendaShell>;
}
