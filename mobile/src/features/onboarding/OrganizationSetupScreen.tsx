import {useEffect,useState} from 'react';
import {KeyboardAvoidingView,Platform,ScrollView,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,Busy,FormField,styles as ui} from '../agenda/ui';
import {mobileStyles as ms} from '../../components/mobile';
import {colors} from '../../theme/tokens';
import {setupMessages} from './messages';

/** Optional step after the first access (founder only): name and contacts, saved or postponed.
 * Uses the same endpoint and checks as the Organization screen; the logo is sent from the web. */
export function OrganizationSetupScreen(){
 const {controller,language}=useAuth();const t=setupMessages[language];
 const [form,setForm]=useState({name:'',email:'',phone:''});const [loaded,setLoaded]=useState<'loading'|'ready'|'error'>('loading');
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;void controller.myOrganization().then(org=>{if(active){setForm({name:org.name??'',email:org.email??'',phone:org.phone??''});setLoaded('ready');}}).catch(()=>{if(active)setLoaded('error');});return()=>{active=false;};},[controller,attempt]);
 const finish=async(action:'save'|'later')=>{if(busy)return;setError('');
  if(action==='save'){if(form.name.trim().length<2){setError(t.nameRequired);return;}if(form.email.trim()&&!/^\S+@\S+\.\S+$/.test(form.email.trim())){setError(t.emailInvalid);return;}}
  setBusy(true);
  try{if(action==='save')await controller.updateOrganization({name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim()});await controller.finishOrganizationSetup(action);}
  catch{setError(t.failed);} // typed values stay on screen
  finally{setBusy(false);}};
 return <SafeAreaView style={{flex:1,backgroundColor:colors.background}} edges={['top','bottom','left','right']}>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView contentContainerStyle={[ms.list,{width:'100%',maxWidth:720,alignSelf:'center'}]} keyboardShouldPersistTaps="handled">
    <Text style={ui.muted}>{t.step}</Text>
    <Text style={ui.heading} accessibilityRole="header">{t.title}</Text>
    <Text style={ui.body}>{t.description}</Text>
    {loaded==='loading'?<Busy label={t.loading}/>:loaded==='error'?<View style={{gap:8}}><Text style={ui.error} accessibilityRole="alert">{t.loadFailed}</Text><AgendaButton label={t.retry} onPress={()=>{setLoaded('loading');setAttempt(v=>v+1);}}/></View>:<>
     <FormField label={t.name}><TextInput accessibilityLabel={t.name} value={form.name} onChangeText={name=>setForm(f=>({...f,name}))} maxLength={255} editable={!busy} style={ui.fieldControl}/></FormField>
     <FormField label={t.email}><TextInput accessibilityLabel={t.email} value={form.email} onChangeText={email=>setForm(f=>({...f,email}))} keyboardType="email-address" autoCapitalize="none" editable={!busy} style={ui.fieldControl}/></FormField>
     <FormField label={t.phone} hint={t.contactsHint}><TextInput accessibilityLabel={t.phone} value={form.phone} onChangeText={phone=>setForm(f=>({...f,phone}))} keyboardType="phone-pad" maxLength={30} editable={!busy} style={ui.fieldControl}/></FormField>
     {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
     <AgendaButton variant="primary" busy={busy} label={t.save} disabled={busy} onPress={()=>void finish('save')}/>
     <AgendaButton label={t.later} disabled={busy} onPress={()=>void finish('later')}/>
    </>}
   </ScrollView>
  </KeyboardAvoidingView>
 </SafeAreaView>;
}
