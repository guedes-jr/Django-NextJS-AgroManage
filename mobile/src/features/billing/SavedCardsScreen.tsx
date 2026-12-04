import {useEffect,useState} from 'react';
import {AccessibilityInfo,Alert,Animated,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaFormShell} from '../workspace/AppShell';
import {SettingsBanner} from '../workspace/SettingsBanner';
import {AgendaButton,FormField,StatusPill,styles as ui} from '../agenda/ui';
import {ErrorState,Notice,SectionLabel,SkeletonList,mobileStyles as ms} from '../../components/mobile';
import {firstApiMessage} from '../../services/authApi';
import {colors,radius,space,type} from '../../theme/tokens';
import {HomeIcon} from '../home/HomeIcon';
import {canEditOrganization} from '../organization/contracts';
import {organizationMessages} from '../organization/messages';
import {billingMessages} from './messages';
import {cardLabel,cardRegistrationSchema,type CardRegistration} from './savedCardContracts';
import {savedCardMessages} from './savedCardMessages';

const fields=[
 {name:'number',label:'number',length:19,numeric:true},
 {name:'name',label:'name',length:100},
 {name:'expiry_month',label:'month',length:2,numeric:true},
 {name:'expiry_year',label:'year',length:4,numeric:true},
 {name:'cvv',label:'cvv',length:4,numeric:true},
 {name:'document',label:'document',length:14,numeric:true},
 {name:'email',label:'email',length:254},
 {name:'postal_code',label:'postal',length:8,numeric:true},
 {name:'address_number',label:'addressNumber',length:20},
 {name:'phone',label:'phone',length:11,numeric:true},
] as const;
const emptyForm:CardRegistration={number:'',name:'',expiry_month:'',expiry_year:'',cvv:'',document:'',email:'',postal_code:'',address_number:'',phone:''};

export function SavedCardsScreen(){
 const {state,controller,language}=useAuth();
 const router=useRouter();
 const client=useQueryClient();
 const t=savedCardMessages[language],org=organizationMessages[language],billing=billingMessages[language];
 const allowed=state.status==='signedIn'&&canEditOrganization(state.session.user);
 const query=useQuery({queryKey:['saved-subscription-cards'],enabled:allowed,queryFn:({signal})=>controller.savedCards(signal)});
 const invoices=useQuery({queryKey:['plan-invoices'],enabled:allowed,queryFn:({signal})=>controller.planInvoices(signal)});
 const cards=query.data?.cards??[];
 const primary=cards.find(card=>card.is_default)??cards[0];
 const history=invoices.data?.results.filter(row=>row.status==='paid').sort((a,b)=>(b.paid_at??b.due_date).localeCompare(a.paid_at??a.due_date))??[];
 const money=(amount:string)=>Number(amount).toLocaleString(language,{style:'currency',currency:'BRL'});
 const date=(value:string)=>new Date(value).toLocaleDateString(language);
 const method=(value?:string|null)=>value==='pix'?billing.pix:value==='boleto'?billing.boleto:value==='credit_card'?billing.card:'—';
 const [showForm,setShowForm]=useState(false);
 const [form,setForm]=useState(emptyForm);
 const [busy,setBusy]=useState(false);
 const [cvvFocused,setCvvFocused]=useState(false);
 const [reducedMotion,setReducedMotion]=useState(true);
 const [notice,setNotice]=useState<{text:string;ok:boolean}|null>(null);
 const [animation]=useState(()=>new Animated.Value(0));
 useEffect(()=>{
  let active=true;
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReducedMotion(value);});
  const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReducedMotion);
  return()=>{active=false;listener.remove();};
 },[]);
 useEffect(()=>{
  if(reducedMotion){animation.setValue(0);return;}
  const transition=Animated.timing(animation,{toValue:cvvFocused?1:0,duration:180,useNativeDriver:true});
  transition.start();
  return()=>transition.stop();
 },[animation,cvvFocused,reducedMotion]);

 const run=async(action:()=>Promise<void>)=>{
  if(busy)return;
  setBusy(true);setNotice(null);
  try{await action();await client.invalidateQueries({queryKey:['saved-subscription-cards']});}
  catch(error){setNotice({text:firstApiMessage((error as {response?:{data?:unknown}})?.response?.data)??t.saveError,ok:false});}
  finally{setBusy(false);}
 };
 const save=()=>{
  const input=cardRegistrationSchema.safeParse(form);
  setForm(current=>({...current,cvv:''}));
  if(!input.success){setNotice({text:t.checkFields,ok:false});return;}
  void run(async()=>{
   try{await controller.registerSavedCard(input.data);setNotice({text:t.saved,ok:true});setShowForm(false);}
   finally{setForm(emptyForm);setCvvFocused(false);}
  });
 };
 const toggleForm=()=>{
  setForm(emptyForm);setCvvFocused(false);setShowForm(value=>!value);
 };
 const remove=(card:NonNullable<typeof primary>)=>Alert.alert(t.remove,t.confirmRemove.replace('{card}',cardLabel(card)),[
  {text:org.cancel,style:'cancel'},
  {text:t.remove,style:'destructive',onPress:()=>void run(async()=>{
   await controller.removeSavedCard(card.id);setNotice({text:t.removed,ok:true});
  })},
 ]);
 const shareHistory=async()=>{
  try{await Share.share({message:[org.paymentHistory,...history.map(row=>`${row.paid_at?date(row.paid_at):'—'} · ${row.number} · ${money(row.total)} · ${method(row.payment_method)}`)].join('\n')});}
  catch{setNotice({text:billing.shareFailed,ok:false});}
 };
 const goBack=()=>{if(router.canGoBack())router.back();else router.replace('/organization');};

 return <AgendaFormShell title={t.pageTitle} backLabel={t.back} onBack={goBack}>
  <ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled">
   <SettingsBanner title={t.pageTitle} subtitle={t.pageSubtitle} icon="card" rural/>
   <SectionLabel title={t.list}/>
   {!allowed?<Notice tone="neutral" text={t.adminOnly}/>:query.isPending?<SkeletonList rows={3}/>:query.isError?
    <ErrorState message={t.loadError} language={language} onRetry={()=>void query.refetch()}/>:
    !query.data?.available?<Notice tone="neutral" text={t.unavailable}/>:<>
     {primary?<View style={styles.preview}>
      <View style={styles.previewHeader}><Text style={styles.previewText}>Fazenda Mais</Text>{primary.is_default&&<StatusPill label={t.default} tone="success"/>}</View>
      <HomeIcon name="card" size={24} color={colors.surface}/>
      <Text style={[styles.previewText,type.numeric]}>•••• •••• •••• {primary.last_four}</Text>
      {!!primary.brand&&<Text style={styles.previewText}>{primary.brand}</Text>}
      {!!primary.last_used_at&&<Text style={styles.previewText}>{t.lastUsed.replace('{date}',date(primary.last_used_at))}</Text>}
     </View>:<Notice tone="neutral" text={t.empty}/>}
     <View style={ui.card}><SectionLabel title={t.quick}/>
      <AgendaButton label={showForm?t.closeForm:t.add} onPress={toggleForm} disabled={busy}/>
      {primary&&<AgendaButton label={t.remove} onPress={()=>remove(primary)} disabled={busy}/>}
     </View>
     {showForm&&<>
     <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.preview,{transform:[{scale:animation.interpolate({inputRange:[0,1],outputRange:[1,0.97]})}]}]}>
      <HomeIcon name="card" size={24} color={colors.surface}/>
      <Text style={[type.recordTitle,type.numeric,{color:colors.surface}]}>
       {cvvFocused?t.cvv:`•••• •••• •••• ${form.number.length>=13?form.number.slice(-4):'••••'}`}
      </Text>
     </Animated.View>
     <View style={ui.card}>
      {fields.map(field=>{
       const numeric='numeric' in field&&field.numeric;
       return <FormField key={field.name} label={t[field.label]}>
        <TextInput accessibilityLabel={t[field.label]} style={ui.fieldControl} editable={!busy}
         value={form[field.name]} maxLength={field.length} autoCorrect={false}
         autoCapitalize={field.name==='email'?'none':'sentences'}
         keyboardType={numeric?'number-pad':field.name==='email'?'email-address':'default'}
         secureTextEntry={field.name==='cvv'} autoComplete={field.name==='cvv'?'off':undefined}
         onFocus={field.name==='cvv'?()=>setCvvFocused(true):undefined}
         onBlur={field.name==='cvv'?()=>setCvvFocused(false):undefined}
         onChangeText={value=>setForm(current=>({...current,[field.name]:numeric?value.replace(/\D/g,''):value}))}/>
       </FormField>;
      })}
      <AgendaButton label={t.save} variant="primary" disabled={busy} busy={busy} onPress={save}/>
     </View>
     </>}
     {cards.filter(card=>card.id!==primary?.id).map(card=><View style={styles.cardRow} key={card.id}>
      <Text style={[type.recordTitle,type.numeric]}>{cardLabel(card)}</Text>
      <AgendaButton label={t.setDefault} disabled={busy} onPress={()=>void run(async()=>{await controller.makeDefaultCard(card.id);})}/>
      <AgendaButton label={t.remove} disabled={busy} onPress={()=>remove(card)}/>
     </View>)}
    </>}
   {!!notice&&<Notice tone={notice.ok?'success':'danger'} text={notice.text}/>}
   <View style={ui.card}><SectionLabel title={t.security}/><Text style={type.meta}>{t.securityNote}</Text>
    <AgendaButton label={t.securityAction} onPress={()=>router.push('/profile')}/>
   </View>
   {allowed&&<View style={ui.card}>
    <SectionLabel title={org.paymentHistory}/>
    {invoices.isPending?<SkeletonList rows={2}/>:invoices.isError?<ErrorState message={org.invoicesError} language={language} onRetry={()=>void invoices.refetch()}/>:
     !history.length?<Text style={type.meta}>{org.emptyHistory}</Text>:<>
      {history.map(row=><View key={row.id} style={styles.historyRow}>
       <Text style={type.recordTitle}>{row.number} · {money(row.total)}</Text>
       <Text style={type.meta}>{row.paid_at?date(row.paid_at):'—'} · {method(row.payment_method)}</Text>
      </View>)}
      <AgendaButton label={t.shareHistory} onPress={()=>void shareHistory()}/>
     </>}
   </View>}
   <AgendaButton label={org.billingHelp} onPress={()=>router.push('/support')}/>
  </ScrollView>
 </AgendaFormShell>;
}

const styles=StyleSheet.create({
 preview:{backgroundColor:colors.forest,borderRadius:radius.lg,padding:space.lg,gap:space.md,width:'100%',maxWidth:360},
 previewHeader:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:space.xs},
 previewText:{...type.recordTitle,color:colors.surface},
 historyRow:{paddingVertical:space.sm,borderBottomWidth:1,borderColor:colors.borderSoft,gap:space.xs},
 cardRow:{...ui.card,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'},
});
