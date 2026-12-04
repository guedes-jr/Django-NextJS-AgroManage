import {SettingsBanner} from '../workspace/SettingsBanner';
import {useState} from 'react';
import {ScrollView,Switch,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,Busy,StatusPill,styles as s} from '../agenda/ui';
import {AgendaFormShell as AgendaShell} from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {colors} from '../../theme/tokens';
import {canManageBackup,errorKey,type BackupOverview,type BackupPolicyInput,type BackupRun} from './contracts';
import {backupMessages} from './messages';

const TONE:Record<BackupRun['status'],'success'|'danger'|'neutral'|'warning'>={verified:'success',failed:'danger',expired:'neutral',queued:'warning',generating:'warning',transferring:'warning',verifying:'warning'};
const offline=(error:unknown)=>(error as {key?:string})?.key==='offline';

/** Organization → Backup (administrator): last verified copy, next run, history; activation, frequency and time. */
export function BackupScreen(){
 const {state,controller,language}=useAuth();const router=useRouter();const client=useQueryClient();
 const t=backupMessages[language],w=workspaceMessages[language];
 const allowed=state.status==='signedIn'&&canManageBackup(state.session.user.access.role);
 const q=useQuery({queryKey:['organization-backup'],enabled:allowed,queryFn:({signal})=>controller.backupOverview(signal)});
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const back=()=>router.canGoBack()?router.back():router.replace('/');
 const when=(value:string|null)=>value?new Date(value).toLocaleString(language):'—';
 const size=(value:number|null)=>value==null?'—':`${new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value/1024/1024)} MB`;
 const act=async(work:()=>Promise<unknown>,done:string)=>{setBusy(true);setMessage('');try{const result=await work();if(result&&typeof result==='object'&&'policy' in result)client.setQueryData(['organization-backup'],result as BackupOverview);else await q.refetch();setMessage(done);}catch(error){setMessage(offline(error)?t.offline:t.saveFailed);}finally{setBusy(false);}};
 const save=(input:BackupPolicyInput)=>void act(()=>controller.saveBackupPolicy(input),t.saved);
 if(!allowed)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.body}>{t.noAccess}</Text></View></AgendaShell>;
 const d=q.data;
 const weekdays=Array.from({length:7},(_,index)=>new Date(2024,0,1+index).toLocaleDateString(language,{weekday:'short'}));
 return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><ScrollView contentContainerStyle={s.content}>
  <SettingsBanner title={t.title} icon="box"/>
  {q.isPending&&<Busy label={t.loading}/>}
  {q.isError&&!d&&<View style={{gap:8}}><Text style={s.error} accessibilityRole="alert">{offline(q.error)?t.offline:t.failed}</Text><AgendaButton label={t.retry} onPress={()=>void q.refetch()}/></View>}
  {d&&<>
   {d.alerts.map(alert=><Text key={alert.code} style={s.error} accessibilityRole="alert">{t.alert[alert.code]??alert.code}</Text>)}
   <View style={[s.card,{gap:4}]}>
    <Text style={s.muted}>{t.lastVerified}</Text>
    <Text style={[s.heading,{fontVariant:['tabular-nums']}]}>{d.last_verified?when(d.last_verified.verified_at):t.none}</Text>
    <Text style={[s.muted,{fontVariant:['tabular-nums']}]}>{t.next}: {d.policy.enabled?when(d.next_run_at):t.off}</Text>
    <Text style={s.muted}>{t.destination}: {d.destination??t.noDestination}</Text>
    <Text style={s.muted}>{t.retention.replace('{count}',String(d.policy.retention))}</Text>
   </View>
   <View style={[s.card,{gap:10}]}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,minHeight:44}}>
     <Text style={[s.title,{flexShrink:1}]}>{t.enabled}</Text>
     <Switch accessibilityLabel={t.enabled} value={d.policy.enabled} disabled={busy} onValueChange={value=>save({enabled:value})} trackColor={{true:colors.primary}}/>
    </View>
    <Text style={s.label}>{t.frequency}</Text>
    <View style={s.row}>{(['daily','weekly'] as const).map(value=><AgendaButton key={value} label={t[value]} selected={d.policy.frequency===value} disabled={busy} onPress={()=>save({frequency:value})}/>)}</View>
    {d.policy.frequency==='weekly'&&<><Text style={s.label}>{t.weekday}</Text><View style={s.row}>{weekdays.map((label,index)=><AgendaButton key={index} label={label} selected={d.policy.weekday===index} disabled={busy} onPress={()=>save({weekday:index})}/>)}</View></>}
    <Text style={s.label}>{t.hour}</Text>
    <View style={s.row}>{[0,2,4,6,12,18,22].map(hour=><AgendaButton key={hour} label={`${String(hour).padStart(2,'0')}:00`} selected={d.policy.hour===hour} disabled={busy} onPress={()=>save({hour})}/>)}</View>
   </View>
   <AgendaButton variant="primary" label={t.runNow} busy={busy} disabled={busy||!d.destination} onPress={()=>void act(()=>controller.runBackup(),t.queued)}/>
   {!!message&&<Text style={s.muted} accessibilityRole="alert">{message}</Text>}
   <Text style={s.title} accessibilityRole="header">{t.history}</Text>
   {d.runs.length?d.runs.map(run=><View key={run.id} style={[s.card,{gap:4}]}>
    <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8}}><Text style={[s.body,{fontVariant:['tabular-nums']}]}>{when(run.created_at)}</Text><StatusPill label={t.status[run.status]} tone={TONE[run.status]}/></View>
    <Text style={[s.muted,{fontVariant:['tabular-nums']}]}>{size(run.size)}{run.destination?` · ${run.destination}`:''}</Text>
    {!!run.error_code&&<Text style={s.muted}>{t.stage[run.error_stage||'generate']}: {t.error[errorKey(run.error_code)]}</Text>}
   </View>):<Text style={s.muted}>{t.empty}</Text>}
  </>}
 </ScrollView></AgendaShell>;
}
