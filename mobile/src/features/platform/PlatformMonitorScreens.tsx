import {useState} from 'react';
import {useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {EmptyState,ErrorState,FilterChips,KpiStrip,ListRow,Notice,SectionLabel,SkeletonList} from '../../components/mobile';
import {OPERATION_STATUSES,operationTone,type OperationStatus} from './monitorContracts';
import {monitorMessages} from './monitorMessages';
import {PlatformShell,usePlatform} from './PlatformScreens';

const when=(value:string|null|undefined,language:string)=>value?new Date(value).toLocaleString(language,{dateStyle:'short',timeStyle:'short'}):'—';
const pct=(value:number|null,language:string)=>value==null?'—':`${new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value)}%`;

/** Integrations and deliveries (read-only; plan sections 2 and 3). */
export function PlatformIntegrationsScreen(){
 const {controller,language}=usePlatform();const router=useRouter();const t=monitorMessages[language];
 const [status,setStatus]=useState<OperationStatus>('failed');
 const configs=useQuery({queryKey:['platform-integrations'],queryFn:({signal})=>controller.platform((api,tokens,lang)=>api.platformIntegrations(tokens,lang,signal))});
 const operations=useQuery({queryKey:['platform-integration-operations',status],queryFn:({signal})=>controller.platform((api,tokens,lang)=>api.platformIntegrationOperations(tokens,lang,status,signal))});
 const labels:Record<OperationStatus,string>={'':t.all,failed:t.failed,unknown:t.uncertain,skipped:t.skipped,delivered:t.delivered,sent:t.sent};
 const health=(value:string)=>value==='healthy'?t.healthy:value==='error'?t.error:t.unknown;
 return <PlatformShell title={t.integrations} onBack={()=>router.canGoBack()?router.back():router.replace('/platform')} refresh={()=>Promise.all([configs.refetch(),operations.refetch()])}>
  <Notice tone="neutral" text={t.integrationsHint}/>
  <SectionLabel title={t.configured}/>
  {configs.isPending?<SkeletonList rows={2}/>:configs.isError||!configs.data?<ErrorState message={t.failedLoad} language={language} onRetry={()=>void configs.refetch()}/>:!configs.data.length?<EmptyState title={t.noRows}/>:
   configs.data.map(row=><ListRow key={row.id} meta={`${row.purpose_display} · ${row.environment}`} title={row.display_name} subtitle={[row.provider_name,health(row.health.status),row.credentials_expire_at?`${t.expires} ${new Date(`${row.credentials_expire_at}T12:00:00`).toLocaleDateString(language)}`:''].filter(Boolean).join(' · ')}
    status={!row.is_enabled?{label:t.disabled,tone:'neutral'}:row.ready?{label:t.ready,tone:row.health.status==='error'?'danger':'success'}:{label:t.incomplete,tone:'warning'}}/>)}
  <SectionLabel title={t.deliveries}/>
  <FilterChips value={status} onChange={setStatus} label={t.deliveries} options={OPERATION_STATUSES.map(value=>({value,label:labels[value]}))}/>
  {operations.isPending?<SkeletonList rows={3}/>:operations.isError||!operations.data?<ErrorState message={t.failedLoad} language={language} onRetry={()=>void operations.refetch()}/>:!operations.data.length?<EmptyState title={t.noRows}/>:
   operations.data.slice(0,50).map(row=><ListRow key={row.id} meta={`${when(row.created_at,language)} · ${row.provider}${row.channel?` · ${row.channel}`:''}`} title={row.organization?.name??row.operation}
    subtitle={[row.operation,row.reason,`${row.attempts} ${t.attempts}`,row.latency_ms!=null?`${row.latency_ms} ms`:''].filter(Boolean).join(' · ')} status={{label:row.status_display,tone:operationTone(row.status)}}/>)}
 </PlatformShell>;
}

/** Activation of the first useful operation (plan section 11). */
export function PlatformActivationScreen(){
 const {controller,language}=usePlatform();const router=useRouter();const t=monitorMessages[language];
 const q=useQuery({queryKey:['platform-activation'],queryFn:({signal})=>controller.platform((api,tokens,lang)=>api.platformActivation(tokens,lang,signal))});
 const d=q.data;
 return <PlatformShell title={t.activation} onBack={()=>router.canGoBack()?router.back():router.replace('/platform')} refresh={()=>q.refetch()}>
  <Notice tone="neutral" text={t.activationHint}/>
  {q.isPending?<SkeletonList rows={2}/>:q.isError||!d?<ErrorState message={t.failedLoad} language={language} onRetry={()=>void q.refetch()}/>:
   <KpiStrip items={[
    {key:'cohort',label:t.cohort,value:String(d.cohort)},
    {key:'activated',label:t.activated,value:pct(d.activation_rate,language),hint:String(d.activated)},
    {key:'median',label:t.median,value:d.median_hours_to_first_operation==null?'—':`${new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(d.median_hours_to_first_operation)} ${t.hours}`},
    {key:'checklist',label:t.checklist,value:pct(d.checklist_rate,language)},
    {key:'week',label:t.nextWeek,value:pct(d.next_week_return_rate,language),hint:`${d.returned_next_week}/${d.next_week_eligible}`},
   ]}/>}
 </PlatformShell>;
}

/** Backups per organization (plan section 15). */
export function PlatformBackupsScreen(){
 const {controller,language}=usePlatform();const router=useRouter();const t=monitorMessages[language];
 const q=useQuery({queryKey:['platform-backups'],queryFn:({signal})=>controller.platform((api,tokens,lang)=>api.platformBackups(tokens,lang,signal))});
 const alertLabel=(code:string)=>code==='late'?t.late:code==='consecutive_failures'?t.consecutive_failures:code==='quota_exceeded'?t.quota_exceeded:code;
 return <PlatformShell title={t.backups} onBack={()=>router.canGoBack()?router.back():router.replace('/platform')} refresh={()=>q.refetch()}>
  <Notice tone="neutral" text={t.backupsHint}/>
  {q.isPending?<SkeletonList rows={3}/>:q.isError||!q.data?<ErrorState message={t.failedLoad} language={language} onRetry={()=>void q.refetch()}/>:!q.data.results.length?<EmptyState title={t.noRows}/>:
   q.data.results.map(row=><ListRow key={row.organization.id} meta={`${row.frequency==='weekly'?t.weekly:t.daily} · ${String(row.hour).padStart(2,'0')}:00`} title={row.organization.name}
    subtitle={[`${t.lastVerified}: ${row.last_verified_at?when(row.last_verified_at,language):t.never}`,row.last_failure?`${t.lastFailure}: ${row.last_failure.code}`:''].filter(Boolean).join(' · ')}
    status={row.alerts.length?{label:row.alerts.map(alert=>alertLabel(alert.code)).join(' · '),tone:row.alerts.some(alert=>alert.severity==='critical')?'danger':'warning'}:{label:t.onTime,tone:'success'}}/>)}
 </PlatformShell>;
}
