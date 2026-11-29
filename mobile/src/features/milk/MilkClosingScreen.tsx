import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {ScrollView,Text,TextInput,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,Busy,FormField,styles as s} from '../agenda/ui';
import {AgendaFormShell as AgendaShell} from '../workspace/AppShell';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {workspaceMessages} from '../workspace/messages';
import {canCloseMilk,monthSchema,previousMonth,type MilkClosing,type MilkClosingAction} from './closingContracts';
import {closingMessages} from './closingMessages';

/** Monthly milk closing for the selected farm: review pending items, adjust with justification, close or reopen. */
export function MilkClosingScreen(){
 const {state,controller,language}=useAuth();const {farm}=useWorkspace();const router=useRouter();
 const t=closingMessages[language],w=workspaceMessages[language];
 const allowed=state.status==='signedIn'&&canCloseMilk(state.session.user.access.role);
 const [month,setMonth]=useState(previousMonth());const client=useQueryClient();
 const valid=monthSchema.safeParse(month).success;const key=['milk-closing',month,farm?.id??''];
 const q=useQuery({queryKey:key,enabled:allowed&&!!farm&&valid,queryFn:({signal})=>controller.milkClosing(month,farm!.id,signal)});
 const data=q.data??null;
 const [busyAction,setBusyAction]=useState(false);const [error,setError]=useState('');
 const status=busyAction?'busy':q.isFetching&&!data?'loading':q.isError&&!data?'error':'idle';
 const [adjust,setAdjust]=useState<{indicator:'volume'|'revenue'|'feed_cost';amount:string;justification:string}>({indicator:'revenue',amount:'',justification:''});
 const [reason,setReason]=useState('');
 const money=(v:string|null)=>v==null?'—':new Intl.NumberFormat(language,{style:'currency',currency:'BRL'}).format(Number(v));
 const liters=(v:string)=>`${new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(v))} L`;
 const day=(v:string)=>new Date(`${v.slice(0,10)}T12:00:00`).toLocaleDateString(language);
 const run=async(action:()=>Promise<MilkClosing>)=>{setBusyAction(true);setError('');try{client.setQueryData(key,await action());return true;}catch{setError(t.failed);return false;}finally{setBusyAction(false);}};
 const act=(action:MilkClosingAction,body:Record<string,unknown>={})=>data?.id?run(()=>controller.milkClosingAction(data.id!,action,body)):Promise.resolve(false);
 const back=()=>router.canGoBack()?router.back():router.replace('/milk');
 if(!allowed)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.body}>{t.noAccess}</Text></View></AgendaShell>;
 if(!farm)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.body}>{t.noFarm}</Text></View></AgendaShell>;
 const busy=status==='busy'||status==='loading';const editable=!!data&&(data.status==='open'||data.status==='review');const i=data?.indicators;
 return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <Text style={s.muted}>{farm.name}</Text>
  <FormField label={t.month} error={valid?undefined:t.monthInvalid}><TextInput accessibilityLabel={t.month} value={month} onChangeText={setMonth} autoCapitalize="none" keyboardType="numbers-and-punctuation" maxLength={7} style={s.fieldControl}/></FormField>
  {status==='loading'&&!data&&<Busy label={t.loading}/>}
  {status==='error'&&!data&&<View style={{gap:8}}><Text style={s.error} accessibilityRole="alert">{t.failed}</Text><AgendaButton label={t.retry} onPress={()=>void q.refetch()}/></View>}
  {!!error&&<Text style={s.error} accessibilityRole="alert">{error}</Text>}
  {data&&i&&<>
   <Text style={s.badge}>{data.status_display}{data.version>1?` · ${t.version} ${data.version}`:''}</Text>
   {data.status==='closed'&&!!data.closed_by&&<Text style={s.muted}>{t.closedBy} {data.closed_by}{data.closed_at?` · ${day(data.closed_at)}`:''}</Text>}
   {[[t.volume,liters(i.volume_liters),`${liters(i.discarded_liters)} ${t.discarded}`],[t.revenue,money(i.revenue),data.computed.revenue!==i.revenue?`${t.computed}: ${money(data.computed.revenue)}`:''],[t.feedCost,money(i.feed_cost),data.computed.feed_cost!==i.feed_cost?`${t.computed}: ${money(data.computed.feed_cost)}`:''],[t.perLiter,i.feed_cost_per_liter==null?t.noPerLiter:new Intl.NumberFormat(language,{style:'currency',currency:'BRL',minimumFractionDigits:4}).format(Number(i.feed_cost_per_liter)),'']].map(([label,value,note])=>
    <View key={label} style={s.card}><Text style={s.muted}>{label}</Text><Text style={[s.title,{fontVariant:['tabular-nums']}]}>{value}</Text>{!!note&&<Text style={s.muted}>{note}</Text>}</View>)}
   <Text style={s.title}>{t.pending}</Text>
   {data.pending.length?data.pending.map(item=><Text key={item.code} style={s.body}>• {item.message}</Text>):<Text style={s.muted}>{t.noPending}</Text>}
   <Text style={s.title}>{t.collections}</Text>
   {data.sources.revenue.slice(0,30).map(row=><Text key={row.id} style={[s.body,{fontVariant:['tabular-nums']}]}>{day(row.date)} · {liters(row.liters)} · {row.amount==null?t.noPrice:money(row.amount)}</Text>)}
   <Text style={s.title}>{t.feed}</Text>
   {data.sources.feed.slice(0,30).map(row=><Text key={row.id} style={[s.body,{fontVariant:['tabular-nums']}]}>{day(row.date)} · {row.description} · {row.amount==null?t.noCost:money(row.amount)}</Text>)}
   <Text style={s.title}>{t.adjustments}</Text>
   {data.adjustments.map(item=><View key={item.id} style={[s.card,{gap:4}]}><Text style={s.body}>{item.indicator_display}: {item.amount}</Text><Text style={s.muted}>{item.justification} · {item.created_by}</Text>{editable&&<AgendaButton label={t.remove} disabled={busy} onPress={()=>void act('remove-adjustment',{adjustment:item.id})}/>}</View>)}
   {editable&&<View style={{gap:8}}>
    <View style={s.row}>{(['volume','revenue','feed_cost'] as const).map(key=><AgendaButton key={key} label={key==='volume'?t.volume:key==='revenue'?t.revenue:t.feedCost} selected={adjust.indicator===key} onPress={()=>setAdjust(a=>({...a,indicator:key}))}/>)}</View>
    <FormField label={t.amount}><TextInput accessibilityLabel={t.amount} value={adjust.amount} onChangeText={amount=>setAdjust(a=>({...a,amount}))} keyboardType="decimal-pad" style={s.fieldControl}/></FormField>
    <FormField label={t.justification}><TextInput accessibilityLabel={t.justification} value={adjust.justification} onChangeText={justification=>setAdjust(a=>({...a,justification}))} maxLength={500} style={s.fieldControl}/></FormField>
    <AgendaButton label={t.addAdjustment} disabled={busy||!adjust.amount||adjust.justification.trim().length<10} onPress={()=>void act('adjustments',{...adjust,amount:adjust.amount.replace(',','.')}).then(ok=>{if(ok)setAdjust(a=>({...a,amount:'',justification:''}));})}/>
   </View>}
   {data.status==='not_started'&&<AgendaButton variant="primary" busy={busy} label={t.start} disabled={busy} onPress={()=>void run(()=>controller.openMilkClosing(month,farm.id))}/>}
   {data.status==='open'&&<AgendaButton variant="primary" busy={busy} label={t.toReview} disabled={busy} onPress={()=>void act('review',{expected_version:data.version})}/>}
   {data.status==='review'&&<AgendaButton variant="primary" busy={busy} label={t.close} disabled={busy} onPress={()=>void act('close',{expected_version:data.version})}/>}
   {data.status==='closed'&&<View style={{gap:8}}>
    <FormField label={t.reopenReason}><TextInput accessibilityLabel={t.reopenReason} value={reason} onChangeText={setReason} maxLength={500} style={s.fieldControl}/></FormField>
    <AgendaButton label={t.reopen} disabled={busy||reason.trim().length<10} onPress={()=>void act('reopen',{justification:reason,expected_version:data.version}).then(ok=>{if(ok)setReason('');})}/>
   </View>}
   <Text style={s.title}>{t.rules}</Text>
   {data.rules.map(rule=><Text key={rule} style={s.muted}>• {rule}</Text>)}
   {!!data.history.length&&<><Text style={s.title}>{t.history}</Text>{data.history.map(item=><Text key={item.version} style={s.muted}>{t.version} {item.version} · {item.closed_by??'—'} · {item.reopen_reason}</Text>)}</>}
  </>}
 </ScrollView></AgendaShell>;
}
