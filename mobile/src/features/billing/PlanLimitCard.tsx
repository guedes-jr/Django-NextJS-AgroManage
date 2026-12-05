import {useState} from 'react';
import {Alert,Platform,Text,View} from 'react-native';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {canEditOrganization} from '../organization/contracts';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {Notice} from '../../components/mobile';
import {PlanUpgradeStale,exceededRows,type PlanUpgradePreview,type PlanUsageRow} from './planUsageContracts';
import {planLimitMessages} from './planLimitMessages';

// "Agora não" hides the question until the app is opened again (the web asks again on the next day).
const dismissed=new Set<string>();

/**
 * Herd above the contracted tier. Window 1 (this card): what happened and the question.
 * Window 2 (dialog): the prorated amount for this month and the next cycles, before confirming.
 */
export function PlanLimitCard(){
 const {state,controller,language}=useAuth(),client=useQueryClient();
 const t=planLimitMessages[language];
 const user=state.status==='signedIn'?state.session.user:null;
 const usage=useQuery({queryKey:['plan-usage',user?.id],enabled:!!user,staleTime:5*60_000,queryFn:({signal})=>controller.planUsage(signal)});
 const [hidden,setHidden]=useState(()=>new Set(dismissed));
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const money=new Intl.NumberFormat(language,{style:'currency',currency:'BRL'});
 const date=(value:string)=>new Intl.DateTimeFormat(language).format(new Date(`${value}T12:00:00`));
 const admin=!!user&&canEditOrganization(user);
 const rows=usage.data?exceededRows(usage.data).filter(row=>!hidden.has(row.segment_code)):[];
 if(!rows.length)return message?<Notice tone="success" text={message}/>:null;

 const later=(row:PlanUsageRow)=>{dismissed.add(row.segment_code);setHidden(new Set(dismissed));};
 const summary=(values:PlanUpgradePreview)=>{
  const yearly=values.billing_cycle==='yearly';
  const now=values.trialing?t.trialNow:values.period_days?`${money.format(Number(values.prorated_amount))}\n${t.thisMonthDetail(values.remaining_days,values.period_days)}\n${(yearly?t.thisYearTotal:t.thisMonthTotal)(money.format(Number(values.current_period_total)))}`:t.noPeriod;
  const next=(yearly?t.perYear:t.perMonth)(money.format(Number(values.new_monthly_total)*(yearly?12:1)));
  return `${t.newTier}: ${values.new_tier_label}\n\n${t.thisMonth}: ${now}\n\n${yearly?t.nextYears:t.nextMonths}: ${next}${values.period_end?`\n${t.nextFrom(date(values.period_end))}`:''}\n${t.today(money.format(Number(values.current_monthly_total)))}`;
 };
 const ask=(title:string,body:string,ok:string,onOk:()=>void)=>{
  if(Platform.OS==='web'){if(window.confirm(`${title}\n\n${body}`))onOk();return;}
  Alert.alert(title,body,[{text:t.back,style:'cancel'},{text:ok,onPress:onOk}]);
 };
 const confirm=async(values:PlanUpgradePreview)=>{
  setBusy(true);setError('');
  try{
   const result=await controller.planUpgradeConfirm(values);
   setMessage(`${t.done(result.new_tier_label)} ${result.invoice?t.doneInvoice(result.invoice.number,money.format(Number(result.invoice.total))):t.doneNoInvoice}`);
   for(const key of ['plan-usage','plan-invoices'])void client.invalidateQueries({queryKey:[key]});
  }catch(reason){
   if(reason instanceof PlanUpgradeStale){setError(t.stale);ask(t.valuesTitle,summary(reason.preview),t.confirm,()=>void confirm(reason.preview));}
   else setError(t.error);
  }finally{setBusy(false);}
 };
 const values=async(row:PlanUsageRow)=>{
  setBusy(true);setError('');
  try{const preview=await controller.planUpgradePreview(row.segment_code);ask(t.valuesTitle,summary(preview),t.confirm,()=>void confirm(preview));}
  catch{setError(t.error);}
  finally{setBusy(false);}
 };

 return <View style={{gap:10}}>
  {rows.map(row=><View key={row.segment_code} style={[ui.card,{gap:8}]}>
   <Text accessibilityRole="header" style={ui.title}>{t.askTitle}</Text>
   <Text style={ui.body}>{t.askBody(row.segment_name,row.limit,row.metric_label,row.tier_label,row.used)}</Text>
   <Text style={ui.body}>{!row.upgrade?.available?t.askQuote:admin?t.askUpgrade(row.upgrade.tier_label):t.askMember(row.upgrade.tier_label)}</Text>
   <View style={ui.row}>
    {admin&&row.upgrade?.available&&<AgendaButton variant="primary" label={t.seeValues} busy={busy} disabled={busy} onPress={()=>void values(row)}/>}
    <AgendaButton label={t.later} disabled={busy} onPress={()=>later(row)}/>
   </View>
  </View>)}
  {!!error&&<Notice tone="danger" text={error}/>}
  {!!message&&<Notice tone="success" text={message}/>}
 </View>;
}
