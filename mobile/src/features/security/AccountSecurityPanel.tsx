import {useState} from 'react';
import {Alert,Text,TextInput,View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,FormField,StatusPill,styles as ui} from '../agenda/ui';
import {ErrorState,Notice,SectionLabel,SkeletonList} from '../../components/mobile';
import {AuthFailure,firstApiMessage} from '../../services/authApi';
import {colors,space,type} from '../../theme/tokens';
import {accountSecurityMessages} from './accountSecurityMessages';

export function AccountSecurityPanel(){
 const {state,controller,language}=useAuth();
 const t=accountSecurityMessages[language];
 const router=useRouter();
 const enabled=state.status==='signedIn'&&!state.session.user.is_platform_staff&&!state.session.user.affiliate_portal_only;
 const result=useQuery({queryKey:['account-security'],enabled,queryFn:({signal})=>controller.accountSecurity(signal)});
 const [mode,setMode]=useState<'mfa'|'password'|null>(null);
 const [busy,setBusy]=useState(false);
 const [showAll,setShowAll]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [password,setPassword]=useState('');
 const [newPassword,setNewPassword]=useState('');
 const [confirmation,setConfirmation]=useState('');
 const [code,setCode]=useState('');
 const [secret,setSecret]=useState('');
 const [recoveryCodes,setRecoveryCodes]=useState<string[]>([]);
 const close=()=>{setMode(null);setPassword('');setNewPassword('');setConfirmation('');setCode('');setSecret('');setRecoveryCodes([]);setError('');};
 const run=async(action:()=>Promise<void>)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{await action();}
  catch(cause){setError((cause instanceof AuthFailure ? cause.detail : firstApiMessage((cause as {response?:{data?:unknown}})?.response?.data))??t.error);}
  finally{setBusy(false);}
 };
 const refresh=async()=>{await result.refetch();setMessage(t.saved);};
 const date=(value:string)=>new Date(value).toLocaleString(language,{dateStyle:'short',timeStyle:'short'});
 const data=result.data;
 if(!enabled)return null;
 if(result.isPending)return <SkeletonList rows={2}/>;
 if(!data)return <ErrorState message={t.error} language={language} onRetry={()=>void result.refetch()}/>;
 const events:Record<string,string>={login:t.login,password_changed:t.passwordChanged,mfa_enabled:t.mfaEnabled,mfa_disabled:t.mfaDisabled,sessions_revoked:t.sessionsRevoked};
 const current=data.sessions[0];
 const submit=()=>void run(async()=>{
  if(mode==='password'){
   await controller.changeCurrentPassword(password,newPassword,confirmation);close();await refresh();
  }else if(data.mfa_enabled){
   await controller.disableAuthenticator(password,code);close();await refresh();
  }else if(secret){
   const response=await controller.enableAuthenticator(code);
   setRecoveryCodes(response.recovery_codes);setSecret('');setCode('');await refresh();
  }else{
   const response=await controller.startAuthenticator(password);setSecret(response.secret);setPassword('');
  }
 });
 const revoke=()=>Alert.alert(t.revoke,t.confirmRevoke,[
  {text:t.cancel,style:'cancel'},{text:t.revoke,style:'destructive',onPress:()=>void run(async()=>{await controller.revokeOtherSessions();await refresh();})},
 ]);
 return <>
  <View style={[ui.card,{backgroundColor:colors.primarySoft}]}>
   <Text style={type.recordTitle}>{data.mfa_enabled?t.statusOn:t.statusOff}</Text>
   <Text style={type.meta}>{t.lastActivity}: {current?date(current.last_seen_at):t.noActivity}</Text>
  </View>
  <View style={ui.card}>
   <SectionLabel title={t.authentication}/>
   <AgendaButton label={t.manage} disabled={!data.can_revoke_others||busy} onPress={()=>{close();setMode('mfa');}}/>
   {data.has_password?<AgendaButton label={t.changePassword} disabled={busy} onPress={()=>{close();setMode('password');}}/>:<Text style={type.meta}>{t.noPassword}</Text>}
   {!data.can_revoke_others&&<Text style={type.meta}>{t.relogin}</Text>}
   {!!mode&&(recoveryCodes.length?<View style={{gap:space.sm}}>
    <Text style={type.body}>{t.recovery}</Text><Text selectable style={type.body}>{recoveryCodes.join('\n')}</Text><AgendaButton label={t.done} onPress={close}/>
   </View>:<>
    {data.has_password&&!secret&&<FormField label={t.password}><TextInput accessibilityLabel={t.password} style={ui.fieldControl} secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} editable={!busy}/></FormField>}
    {mode==='password'?<>
     <FormField label={t.newPassword}><TextInput accessibilityLabel={t.newPassword} style={ui.fieldControl} secureTextEntry autoComplete="new-password" value={newPassword} onChangeText={setNewPassword} editable={!busy}/></FormField>
     <FormField label={t.confirmPassword}><TextInput accessibilityLabel={t.confirmPassword} style={ui.fieldControl} secureTextEntry autoComplete="new-password" value={confirmation} onChangeText={setConfirmation} editable={!busy}/></FormField>
    </>:<>
     {!!secret&&<><Text style={type.body}>{t.setup}</Text><Text selectable style={type.recordTitle}>{secret}</Text></>}
     {(!!secret||data.mfa_enabled)&&<FormField label={t.code}><TextInput accessibilityLabel={t.code} style={ui.fieldControl} autoComplete="one-time-code" autoCapitalize="none" maxLength={16} value={code} onChangeText={setCode} editable={!busy}/></FormField>}
    </>}
    <AgendaButton variant="primary" label={mode==='password'?t.save:secret?t.enable:data.mfa_enabled?t.disable:t.begin} busy={busy} disabled={busy} onPress={submit}/>
    <AgendaButton label={t.cancel} disabled={busy} onPress={close}/>
   </>)}
   {!!message&&<Notice tone="success" text={message}/>}
   {!!error&&<Notice tone="danger" text={error}/>}
  </View>
  <View style={ui.card}>
   <SectionLabel title={t.sessions}/>
   {data.sessions.length?data.sessions.map(session=><View key={session.id} style={{gap:space.xs}}>
    <Text style={type.body}>{[session.device,session.browser].filter(Boolean).join(' · ')||'—'}</Text>
    <Text style={type.meta}>{date(session.last_seen_at)}</Text>
    {session.current&&<StatusPill label={t.current} tone="success"/>}
   </View>):<Text style={type.meta}>{t.empty}</Text>}
   <AgendaButton label={t.revoke} disabled={!data.can_revoke_others||busy} onPress={revoke}/>
  </View>
  <View style={ui.card}>
   <SectionLabel title={t.history}/>
   {data.events.length?(showAll?data.events:data.events.slice(0,5)).map(event=><View key={event.id} style={{gap:space.xs}}>
    <Text style={type.body}>{events[event.kind]??'—'}</Text>
    <Text style={type.meta}>{[date(event.created_at),event.device,event.browser].filter(Boolean).join(' · ')}</Text>
   </View>):<Text style={type.meta}>{t.empty}</Text>}
   {data.events.length>5&&!showAll&&<AgendaButton label={t.all} onPress={()=>setShowAll(true)}/>}
  </View>
  <View style={ui.card}>
   <SectionLabel title={t.tips}/>
   {[t.tipMfa,t.tipPassword,t.tipLinks].map(tip=><Text style={type.meta} key={tip}>{tip}</Text>)}
   <AgendaButton label={t.help} onPress={()=>router.push('/support')}/>
   <AgendaButton label={t.about} onPress={()=>router.push('/about')}/>
  </View>
 </>;
}
