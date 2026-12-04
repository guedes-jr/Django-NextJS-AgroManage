import {useEffect,useState} from 'react';
import {AccessibilityInfo,Animated,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaFormShell} from '../workspace/AppShell';
import {AgendaButton,FormField,StatusPill,styles as ui} from '../agenda/ui';
import {ErrorState,Notice,SectionLabel,SkeletonList,mobileStyles as ms} from '../../components/mobile';
import {firstApiMessage} from '../../services/authApi';
import {colors,radius,space,type} from '../../theme/tokens';
import {HomeIcon} from '../home/HomeIcon';
import {canEditOrganization} from '../organization/contracts';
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
 const t=savedCardMessages[language];
 const allowed=state.status==='signedIn'&&canEditOrganization(state.session.user);
 const query=useQuery({queryKey:['saved-subscription-cards'],enabled:allowed,queryFn:({signal})=>controller.savedCards(signal)});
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
   try{await controller.registerSavedCard(input.data);setNotice({text:t.saved,ok:true});}
   finally{setForm(emptyForm);setCvvFocused(false);}
  });
 };
 const goBack=()=>{if(router.canGoBack())router.back();else router.replace('/organization');};

 return <AgendaFormShell title={t.manage} backLabel={t.back} onBack={goBack}>
  <ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled">
   {!allowed?<Notice tone="neutral" text={t.adminOnly}/>:query.isPending?<SkeletonList rows={3}/>:query.isError?
    <ErrorState message={t.loadError} language={language} onRetry={()=>void query.refetch()}/>:
    !query.data?.available?<Notice tone="neutral" text={t.unavailable}/>:<>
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
     {!!notice&&<Notice tone={notice.ok?'success':'danger'} text={notice.text}/>}
     <SectionLabel title={t.list}/>
     {query.data.cards.length?query.data.cards.map(card=><View style={styles.cardRow} key={card.id}>
      <Text style={[type.recordTitle,type.numeric]}>{cardLabel(card)}</Text>
      {card.is_default?<StatusPill label={t.default} tone="success"/>:
       <AgendaButton label={t.setDefault} disabled={busy} onPress={()=>void run(async()=>{await controller.makeDefaultCard(card.id);})}/>}
     </View>):<Notice tone="neutral" text={t.empty}/>}
    </>}
  </ScrollView>
 </AgendaFormShell>;
}

const styles=StyleSheet.create({
 preview:{backgroundColor:colors.primary,borderRadius:radius.lg,padding:space.lg,gap:space.xl,maxWidth:320},
 cardRow:{...ui.card,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'},
});
