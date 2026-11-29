import {useState} from 'react';
import {Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles as s} from '../agenda/ui';
import {quickActions} from '../workspace/quickActions';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {stepQuickAction,type Checklist} from './gettingStartedContracts';
import {gettingStartedMessages} from './messages';

/** First steps after the first access (dairy first); same progress on every device. */
export function GettingStartedCard(){
 const {state,controller,language}=useAuth();const router=useRouter();const client=useQueryClient();const {farm,selectFarm}=useWorkspace();
 const t=gettingStartedMessages[language];const user=state.status==='signedIn'?state.session.user:null;
 const enabled=!!user&&['admin','manager'].includes(user.access.role)&&!(state.status==='signedIn'&&state.offline);
 const q=useQuery({queryKey:['getting-started'],enabled,queryFn:({signal})=>controller.gettingStarted(signal)});
 const [busy,setBusy]=useState(false);
 if(!user||!q.data?.visible)return null;
 const act=async(action:'postpone'|'resume')=>{setBusy(true);try{client.setQueryData<Checklist>(['getting-started'],await controller.updateGettingStarted(action));}catch{/* keeps state */}finally{setBusy(false);}};
 if(q.data.state==='postponed')return <View style={[s.card,{gap:8}]}><Text style={s.body}>{t.postponed}</Text><AgendaButton label={t.resume} disabled={busy} onPress={()=>void act('resume')}/></View>;
 const actions=quickActions(user);
 return <View style={[s.card,{gap:8}]} accessibilityLabel={t.title}>
  <Text style={s.title} accessibilityRole="header">{t.title}</Text>
  <Text style={s.muted}>{t.description}</Text>
  {q.data.segments.flatMap(segment=>segment.steps.map(step=>{
   const firstFarm=segment.steps.find(item=>item.code==='farm')?.farm;
   const action=stepQuickAction[step.code]?actions.find(item=>item.id===stepQuickAction[step.code]):undefined;
   const open=()=>{if(firstFarm&&!farm)selectFarm(firstFarm);if(action?.destination)router.push({pathname:action.destination.pathname as never,params:action.destination.params});};
   return <View key={`${segment.code}:${step.code}`} style={{gap:4}}>
    <Text style={step.done?s.muted:s.body}>{step.done?'✓ ':'○ '}{t.steps[step.code]}{step.done?` · ${t.done}`:''}</Text>
    {!step.done&&step.allowed&&action?.destination&&<AgendaButton label={t.go} onPress={open}/>}
    {!step.done&&step.code==='farm'&&<Text style={s.muted}>{t.farmOnWeb}</Text>}
    {!step.done&&!step.allowed&&<Text style={s.muted}>{t.notAllowed}</Text>}
   </View>;}))}
  <AgendaButton label={t.postpone} disabled={busy} onPress={()=>void act('postpone')}/>
 </View>;
}
