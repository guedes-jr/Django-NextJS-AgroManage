import {useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton} from '../agenda/ui';
import {ErrorState,Notice,SkeletonList,mobileStyles as ms} from '../../components/mobile';
import {colors,radius,space,type} from '../../theme/tokens';
import {canReadOrganization,enabledPaymentMethods,invoiceState} from '../organization/contracts';
import {billingMessages} from './messages';
import {InvoicePaymentOptions} from './InvoicePaymentOptions';

/** Only screen while the subscription is suspended for non-payment (no navigation, no other module). */
export function SuspendedPaymentScreen(){
 const {state,controller,language}=useAuth();const t=billingMessages[language];
 const user=state.status==='signedIn'?state.session.user:null;const canPay=!!user&&canReadOrganization(user);
 const inv=useQuery({queryKey:['plan-invoices','suspended'],enabled:canPay,queryFn:({signal})=>controller.planInvoices(signal)});
 const org=useQuery({queryKey:['organization','suspended-payment'],enabled:canPay,queryFn:({signal})=>controller.myOrganization(signal)});
 const offered=enabledPaymentMethods(org.data?.subscription);
 const [notice,setNotice]=useState('');const [checking,setChecking]=useState(false);
 const money=(v:string)=>new Intl.NumberFormat(language,{style:'currency',currency:'BRL'}).format(Number(v));
 const date=(v:string)=>v?new Date(v.length===10?`${v}T12:00:00`:v).toLocaleDateString(language):'';
 const check=async()=>{setChecking(true);setNotice('');try{await controller.refreshAccess();}finally{setChecking(false);}setNotice(t.stillSuspended);};
 const openInvoices=inv.data?.results.filter(row=>{const st=invoiceState(row);return (st==='open'||st==='overdue')&&Number(row.balance)>0;})??[];
 return <SafeAreaView style={{flex:1,backgroundColor:colors.background}} edges={['top','bottom','left','right']}>
  <ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled">
   <Text accessibilityRole="header" style={type.screenTitle}>{t.heading}</Text>
   <Text style={type.body}>{canPay?t.lead:t.memberLead}</Text>
   {canPay&&<>
    {inv.isPending?<SkeletonList rows={2}/>:inv.isError?<ErrorState message={t.error} language={language} onRetry={()=>void inv.refetch()}/>:!openInvoices.length?<Notice tone="info" text={t.noInvoices}/>:openInvoices.map(row=><View key={row.id} style={{borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:space.lg,gap:space.sm,backgroundColor:colors.surface}}>
     <Text style={type.meta}>{t.due} {date(row.due_date)} · {t.invoice} {row.number}</Text>
     <Text style={[type.sectionTitle,type.numeric]}>{money(row.balance)}</Text>
     <InvoicePaymentOptions invoiceId={row.id} offered={offered}/>
    </View>)}
    {!!notice&&<Notice tone="info" text={notice}/>}
    <AgendaButton label={t.check} busy={checking} disabled={checking} onPress={()=>void check()}/>
   </>}
   <AgendaButton label={t.logout} onPress={()=>void controller.signOut()}/>
   <Text style={type.caption}>{t.support}</Text>
  </ScrollView>
 </SafeAreaView>;
}
