import Svg,{Defs,LinearGradient,Rect,Stop} from 'react-native-svg';
import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Alert,Animated,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaFormShell} from '../workspace/AppShell';
import {SettingsBanner} from '../workspace/SettingsBanner';
import {AgendaButton,FormField,styles as ui} from '../agenda/ui';
import {ErrorState,Notice,SectionLabel,SkeletonList,mobileStyles as ms} from '../../components/mobile';
import {firstApiMessage} from '../../services/authApi';
import {colors,radius,space,type} from '../../theme/tokens';
import {HomeIcon} from '../home/HomeIcon';
import {canEditOrganization} from '../organization/contracts';
import {organizationMessages} from '../organization/messages';
import {billingMessages} from './messages';
import {cardLabel,cardRegistrationSchema,isCardRegistrationFieldValid,previewCardBrand,type CardRegistration} from './savedCardContracts';
import {SavedCardPreview} from './SavedCardPreview';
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
 const [step,setStep]=useState(0);
 const saving=useRef(false);
 const [reducedMotion,setReducedMotion]=useState(true);
 const [notice,setNotice]=useState<{text:string;ok:boolean}|null>(null);
 const [animation]=useState(()=>new Animated.Value(0));
 const [slide]=useState(()=>new Animated.Value(0));
 const [sliding,setSliding]=useState(false);
 const slideDirection=useRef(0);
 const field=fields[step]??fields[0];
 const lastStep=step===fields.length-1;
 const onBackFace=field.name==='cvv';
 const numeric='numeric' in field&&field.numeric;
 const brand=previewCardBrand(form.number);
 const number=form.number.length>4?form.number.slice(-4):'••••';
 const expiry=`${form.expiry_month?form.expiry_month.padStart(2,'0'):'MM'}/${form.expiry_year.length===4?form.expiry_year.slice(-2):'AA'}`;
 useEffect(()=>{
  let active=true;
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReducedMotion(value);});
  const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReducedMotion);
  return()=>{active=false;listener.remove();};
 },[]);
 useEffect(()=>{
  if(reducedMotion){animation.setValue(onBackFace?1:0);return;}
  const transition=Animated.timing(animation,{toValue:onBackFace?1:0,duration:420,useNativeDriver:true});
  transition.start();
  return()=>transition.stop();
 },[animation,onBackFace,reducedMotion]);

 useEffect(()=>()=>slide.stopAnimation(),[slide]);
 useEffect(()=>{
  if(!slideDirection.current)return;
  const transition=Animated.timing(slide,{toValue:0,duration:160,useNativeDriver:true});
  transition.start(({finished})=>{
   if(finished){slideDirection.current=0;setSliding(false);}
  });
  return()=>transition.stop();
 },[slide,step]);

 const goToStep=(next:number)=>{
  if(busy||slideDirection.current)return;
  setNotice(null);
  if(reducedMotion){setStep(next);return;}
  const direction=next<step?-1:1;
  slideDirection.current=direction;
  setSliding(true);
  Animated.timing(slide,{toValue:-direction*32,duration:140,useNativeDriver:true}).start(({finished})=>{
   if(!finished)return;
   slide.setValue(direction*32);
   setStep(next);
  });
 };

 const run=async(action:()=>Promise<void>)=>{
  if(busy)return;
  setBusy(true);setNotice(null);
  try{await action();await client.invalidateQueries({queryKey:['saved-subscription-cards']});}
  catch(error){setNotice({text:firstApiMessage((error as {response?:{data?:unknown}})?.response?.data)??t.saveError,ok:false});}
  finally{setBusy(false);}
 };
 const advance=()=>{
  if(busy||saving.current||slideDirection.current)return;
  setNotice(null);
  if(!isCardRegistrationFieldValid(field.name,form)){
   setNotice({text:t.checkFields,ok:false});return;
  }
  if(!lastStep){goToStep(step+1);return;}
  const input=cardRegistrationSchema.safeParse(form);
  if(!input.success){setNotice({text:t.checkFields,ok:false});return;}
  saving.current=true;
  void run(async()=>{
   try{
    await controller.registerSavedCard(input.data);
    setNotice({text:t.saved,ok:true});setShowForm(false);setForm(emptyForm);
   }catch(error){
    setForm(current=>({...current,number:'',cvv:''}));setStep(0);
    throw error;
   }finally{saving.current=false;}
  });
 };
 const toggleForm=()=>{
  setForm(emptyForm);setStep(0);setNotice(null);setShowForm(value=>!value);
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
     {primary?<View style={ui.card}>
      <SavedCardPreview card={primary} defaultLabel={t.default}/>
      {!!primary.last_used_at&&<Text style={type.meta}>{t.lastUsed.replace('{date}',date(primary.last_used_at))}</Text>}
     </View>:<Notice tone="neutral" text={t.empty}/>}
     <View style={ui.card}><SectionLabel title={t.quick}/>
      <AgendaButton label={showForm?t.closeForm:t.add} onPress={toggleForm} disabled={busy||sliding}/>
      {primary&&<AgendaButton label={t.remove} onPress={()=>remove(primary)} disabled={busy}/>}
     </View>
     {showForm&&<View style={ui.card}>
      <View style={styles.cardScene} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
       <Animated.View style={[styles.face,{
        opacity:animation.interpolate({inputRange:[0,0.49,0.5,1],outputRange:[1,1,0,0]}),
        transform:[{perspective:800},{rotateY:animation.interpolate({inputRange:[0,1],outputRange:['0deg','180deg']})}],
       }]}>
        <RegistrationGradient accent={brand.accent}/>
        <View style={styles.previewHeader}><Text style={styles.previewText}>Fazenda Mais</Text><HomeIcon name="card" size={22} color={colors.surface}/></View>
        <View style={styles.previewHeader}><View style={styles.chip}/><Text style={styles.previewText}>{brand.name}</Text></View>
        <Text style={[styles.previewText,type.numeric]}>•••• •••• •••• {number}</Text>
        <View style={styles.previewHeader}><Text numberOfLines={1} style={styles.holder}>{form.name.trim()||t.name}</Text><Text style={styles.previewText}>{expiry}</Text></View>
       </Animated.View>
       <Animated.View style={[styles.face,styles.backFace,{
        opacity:animation.interpolate({inputRange:[0,0.5,0.51,1],outputRange:[0,0,1,1]}),
        transform:[{perspective:800},{rotateY:animation.interpolate({inputRange:[0,1],outputRange:['-180deg','0deg']})}],
       }]}>
        <RegistrationGradient accent={brand.accent}/>
        <View style={styles.stripe}/>
        <Text style={styles.previewText}>{t.cvv}</Text>
        <Text style={styles.code}>{form.cvv?'•'.repeat(form.cvv.length):'•••'}</Text>
       </Animated.View>
      </View>
      <View style={styles.slideClip}>
       <Animated.View style={{transform:[{translateX:slide}],opacity:slide.interpolate({inputRange:[-32,0,32],outputRange:[0,1,0]})}}>
        <FormField key={field.name} label={t[field.label]}>
         <TextInput accessibilityLabel={t[field.label]} style={ui.fieldControl} editable={!busy}
          value={form[field.name]} maxLength={field.length} autoCorrect={false}
          autoCapitalize={field.name==='email'?'none':'sentences'}
          keyboardType={numeric?'number-pad':field.name==='email'?'email-address':'default'}
          secureTextEntry={onBackFace} autoComplete={onBackFace?'off':undefined}
          onChangeText={value=>setForm(current=>({...current,[field.name]:numeric?value.replace(/\D/g,''):value}))}/>
        </FormField>
       </Animated.View>
      </View>
      <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={t.add}
       accessibilityValue={{min:0,max:fields.length,now:step+1}}>
       <View style={[styles.progressFill,{flex:step+1}]}/><View style={{flex:fields.length-step-1}}/>
      </View>
      {!!notice&&!notice.ok&&<Notice tone="danger" text={notice.text}/>}
      {step>0&&<AgendaButton label={t.previous} disabled={busy||sliding} onPress={()=>goToStep(step-1)}/>}
      <AgendaButton label={lastStep?t.save:t.next} variant="primary" disabled={busy||sliding} busy={busy} onPress={advance}/>
     </View>}
     {cards.filter(card=>card.id!==primary?.id).map(card=><View style={styles.cardRow} key={card.id}>
      <Text style={[type.recordTitle,type.numeric]}>{cardLabel(card)}</Text>
      <AgendaButton label={t.setDefault} disabled={busy} onPress={()=>void run(async()=>{await controller.makeDefaultCard(card.id);})}/>
      <AgendaButton label={t.remove} disabled={busy} onPress={()=>remove(card)}/>
     </View>)}
    </>}
   {!!notice&&(!showForm||notice.ok)&&<Notice tone={notice.ok?'success':'danger'} text={notice.text}/>}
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

function RegistrationGradient({accent}:{accent:string}){
 return <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
  <Defs><LinearGradient id="registrationCard" x1="0%" y1="100%" x2="100%" y2="0%">
   <Stop offset="0" stopColor="#092e22"/>
   <Stop offset=".55" stopColor="#196740"/>
   <Stop offset="1" stopColor={accent}/>
  </LinearGradient></Defs>
  <Rect width="100%" height="100%" fill="url(#registrationCard)"/>
 </Svg>;
}

const styles=StyleSheet.create({
 previewHeader:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:space.xs},
 previewText:{...type.recordTitle,color:colors.surface},
 slideClip:{overflow:'hidden',padding:2,margin:-2},
 progress:{height:5,flexDirection:'row',backgroundColor:colors.borderSoft,borderRadius:3,overflow:'hidden'},
 progressFill:{backgroundColor:colors.primary},
 cardScene:{minHeight:154,width:'100%',maxWidth:360},
 face:{...StyleSheet.absoluteFill,backgroundColor:colors.forest,borderRadius:radius.lg,overflow:'hidden',padding:space.md,gap:space.xs,justifyContent:'space-between',backfaceVisibility:'hidden'},
 backFace:{alignItems:'flex-end',justifyContent:'center',gap:space.sm},
 holder:{...type.meta,color:colors.surface,flex:1,textTransform:'uppercase'},
 chip:{width:28,height:19,borderRadius:4,backgroundColor:'#e0c88d'},
 stripe:{height:23,alignSelf:'stretch',backgroundColor:'#082319'},
 code:{...type.recordTitle,backgroundColor:colors.surface,color:colors.forest,borderRadius:4,minWidth:65,textAlign:'right',paddingHorizontal:space.sm},
 historyRow:{paddingVertical:space.sm,borderBottomWidth:1,borderColor:colors.borderSoft,gap:space.xs},
 cardRow:{...ui.card,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'},
});
