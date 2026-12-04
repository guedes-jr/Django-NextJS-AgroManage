import {useState} from 'react';
import {Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {Notice,SectionLabel} from '../../components/mobile';
import {space,type} from '../../theme/tokens';
import {firstApiMessage} from '../../services/authApi';
import {enabledPaymentMethods,type Organization,type PaymentMethod} from '../organization/contracts';
import {onboardingMessages} from '../onboarding/messages';
import {billingMessages} from './messages';

export function SubscriptionPaymentPreference({subscription,editable,onSave}:{
 subscription:NonNullable<Organization['subscription']>;
 editable:boolean;
 onSave:(method:PaymentMethod)=>void;
}){
 const {controller,language}=useAuth();
 const router=useRouter();
 const t=billingMessages[language],copy=onboardingMessages[language];
 const offered=enabledPaymentMethods(subscription);
 const saved=offered.find(method=>method===subscription.preferred_payment_method);
 const [picked,setPicked]=useState<PaymentMethod|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<{text:string;ok:boolean}|null>(null);
 const selected=offered.find(method=>method===picked)??saved;
 const labels:Record<PaymentMethod,string>={pix:t.pix,boleto:t.methodBoleto,credit_card:t.card};

 const save=async()=>{
  if(!editable||busy||!selected||selected===saved)return;
  setBusy(true);setMessage(null);
  try{
   await controller.savePaymentMethod(selected);
   onSave(selected);
   setPicked(null);
   setMessage({text:copy.methodSaved,ok:true});
  }catch(error){
   setMessage({text:firstApiMessage((error as {response?:{data?:unknown}})?.response?.data)??copy.subscribeError,ok:false});
  }finally{setBusy(false);}
 };

 return <View style={ui.card}>
  <SectionLabel title={t.settingsTitle}/>
  <Text style={type.meta}>{t.preferenceHint}</Text>
  {!offered.length?<Notice tone="neutral" text={t.noMethods}/>:editable?<>
   <Text style={type.body}>{t.preference} · {saved?labels[saved]:t.noPreference}</Text>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:space.sm}}>
    {offered.map(method=><AgendaButton key={method} label={labels[method]} selected={selected===method} disabled={busy} onPress={()=>{setPicked(method);setMessage(null);}}/>)}
   </View>
   <AgendaButton label={copy.saveMethod} busy={busy} disabled={busy||!selected||selected===saved} onPress={()=>void save()}/>
   {subscription.status==='trialing'&&<AgendaButton variant="primary" label={copy.subscribeNow} onPress={()=>router.push('/subscribe')}/>}
  </>:<Text style={type.body}>{t.preference} · {saved?labels[saved]:t.noPreference}</Text>}
  {message&&<Notice tone={message.ok?'success':'danger'} text={message.text}/>}
 </View>;
}
