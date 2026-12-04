import {useCallback,useState} from 'react';
import {Linking,Pressable,RefreshControl,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {WorkspaceShell} from '../workspace/WorkspaceShell';
import {workspaceMessages} from '../workspace/messages';
import {AgendaButton,FormField,StatusPill,styles as ui} from '../agenda/ui';
import {HomeIcon} from '../home/HomeIcon';
import {parseApiUrl} from '../../config/environment';
import {colors,radius,space,type} from '../../theme/tokens';
import {ActionGroup,ActionRow,DetailHeader,EmptyState,ErrorState,IconTile,InfoList,MetricGrid,Notice,SectionLabel,SkeletonList,WebFallback,mobileStyles as ms} from '../../components/mobile';
import {canReadTeam} from '../team/contracts';
import {addressLine,canEditOrganization,canReadOrganization,enabledPaymentMethods,invoiceState,type InvoiceState,type PaymentMethod,couponSchema,priceDiscounts} from './contracts';
import {organizationMessages} from './messages';
import {canManageBackup} from '../backup/contracts';
import {backupMessages} from '../backup/messages';
import {InvoicePaymentOptions} from '../billing/InvoicePaymentOptions';
import {SavedCardPayment} from '../billing/SavedCardPayment';
import {savedCardMessages} from '../billing/savedCardMessages';
import {onboardingMessages} from '../onboarding/messages';
import {billingMessages} from '../billing/messages';

async function openWeb(){const site=parseApiUrl(process.env.EXPO_PUBLIC_SITE_URL??'https://fazendamais.com',__DEV__);if(!site)throw Error('site');await Linking.openURL(new URL('/home/settings',site).href);}
export function OrganizationScreen(){
 const {state,controller,language}=useAuth();const router=useRouter();const client=useQueryClient();const t=organizationMessages[language],w=workspaceMessages[language];
 const user=state.status==='signedIn'?state.session.user:null;
 const allowed=!!user&&canReadOrganization(user),editable=!!user&&canEditOrganization(user);
 const q=useQuery({queryKey:['organization-settings'],enabled:allowed,queryFn:({signal})=>controller.myOrganization(signal)});
 const inv=useQuery({queryKey:['plan-invoices'],enabled:allowed,queryFn:({signal})=>controller.planInvoices(signal)});
 const {refetch}=q;const refetchInvoices=inv.refetch;useFocusEffect(useCallback(()=>{if(allowed){void refetch();void refetchInvoices();}},[allowed,refetch,refetchInvoices]));
 const [selection,setSelection]=useState<{id:string;method:PaymentMethod}|null>(null);
 const stateLabel:Record<InvoiceState,string>={open:t.openLabel,overdue:t.overdueLabel,paid:t.paidLabel,void:t.voidLabel};
 const dateLabel=(v:string)=>new Date(`${v}T12:00:00`).toLocaleDateString(language);
 const [editing,setEditing]=useState(false);const [form,setForm]=useState({name:'',email:'',phone:''});const [errors,setErrors]=useState<{name?:string;email?:string}>({});const [busy,setBusy]=useState(false);const [notice,setNotice]=useState<{text:string;ok:boolean}|null>(null);const [refreshing,setRefreshing]=useState(false);const [linkFailed,setLinkFailed]=useState(false);
 const o=q.data;const price=o?.subscription?.price??null;
 const openInvoices=inv.data?.results.filter(row=>(row.status==='open'||row.status==='overdue')&&Number(row.balance)>0)??[];
 const offered=o?.subscription?.payment_methods?enabledPaymentMethods(o.subscription):[];
 const payment=billingMessages[language];
 const paymentActions=([
  {method:'pix',icon:'qr',label:payment.generatePix},
  {method:'boleto',icon:'printer',label:payment.openBoleto},
  {method:'credit_card',icon:'card',label:payment.card},
 ] as const).filter(({method})=>offered.includes(method));
 const [paymentCheck,setPaymentCheck]=useState<{message:string;paid:boolean}|null>(null);
 const checkPayment=async()=>{
  setPaymentCheck(null);
  const result=await inv.refetch();
  if(result.isError){setPaymentCheck({message:t.invoicesError,paid:false});return;}
  const paid=result.data?.results.some(row=>row.status==='paid'&&openInvoices.some(previous=>previous.id===row.id))??false;
  setPaymentCheck({message:paid?payment.confirmed:payment.notConfirmed,paid});
  if(paid)await controller.refreshAccess();
 };
 const [coupon,setCoupon]=useState('');const [couponError,setCouponError]=useState('');const [couponBusy,setCouponBusy]=useState(false);
 const applyCoupon=async()=>{if(couponBusy)return;if(!couponSchema.safeParse(coupon).success){setCouponError(t.couponInvalid);return;}setCouponBusy(true);setNotice(null);
  try{await controller.redeemCoupon(coupon);setCoupon('');setNotice({text:t.couponApplied,ok:true});void client.invalidateQueries({queryKey:['organization-settings']});void refetch();}
  catch(err){const data=isAxiosError(err)&&err.response&&err.response.status<500&&err.response.data&&typeof err.response.data==='object'?Object.values(((err.response.data as {error?:{detail?:unknown}}).error?.detail??err.response.data) as Record<string,unknown>).flat().filter(x=>typeof x==='string').join(' '):'';setCouponError(data||t.couponFailed);}
  finally{setCouponBusy(false);}};
 const money=(v:string|number|null|undefined)=>v==null?'—':new Intl.NumberFormat(language,{style:'currency',currency:'BRL'}).format(Number(v));
 const save=async()=>{if(busy)return;const e={name:form.name.trim().length<2?t.errName:undefined,email:form.email.trim()&&!/^\S+@\S+\.\S+$/.test(form.email.trim())?t.errEmail:undefined};setErrors(e);if(e.name||e.email)return;setBusy(true);setNotice(null);
  try{await controller.updateOrganization({name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim()});setEditing(false);setNotice({text:t.saved,ok:true});void client.invalidateQueries({queryKey:['organization-settings']});void refetch();}
  catch(err){const data=isAxiosError(err)&&err.response?.data&&typeof err.response.data==='object'?Object.values(err.response.data as Record<string,unknown>).flat().filter(x=>typeof x==='string').join(' '):'';setNotice({text:data||t.failed,ok:false});}
  finally{setBusy(false);}};
 return <WorkspaceShell active="settings" title={t.title}><ScrollView contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async()=>{setRefreshing(true);try{await Promise.all([refetch(),inv.refetch()]);}finally{setRefreshing(false);}}} tintColor={colors.primary} colors={[colors.primary]}/>}>
  {!allowed?<EmptyState title={w.noAccess}/>:q.isPending?<SkeletonList rows={3}/>:q.isError||!o?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:<>
   <DetailHeader meta={o.document||t.subtitle} title={o.name} leading={<IconTile tone="brand"><HomeIcon name="home" size={22} color={colors.primary}/></IconTile>} status={[...(o.plan_display?[{label:`${t.plan}: ${o.plan_display}`,tone:'info' as const}]:[]),...(o.status_display?[{label:o.status_display,tone:'success' as const}]:[])]}>
    <MetricGrid columns={2} items={[{label:t.farms,value:String(o.farms_count??'—')},{label:t.storage,value:o.storage_used!=null?new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(o.storage_used):'—',unit:'MB'}]}/>
   </DetailHeader>
   {notice&&<Notice tone={notice.ok?'success':'danger'} text={notice.text}/>}
   {editing?<>
    <FormField label={t.name} error={errors.name}><TextInput accessibilityLabel={t.name} value={form.name} onChangeText={name=>setForm(f=>({...f,name}))} maxLength={255} style={ui.fieldControl}/></FormField>
    <FormField label={t.email} error={errors.email}><TextInput accessibilityLabel={t.email} value={form.email} onChangeText={email=>setForm(f=>({...f,email}))} keyboardType="email-address" autoCapitalize="none" maxLength={254} style={ui.fieldControl}/></FormField>
    <FormField label={t.phone}><TextInput accessibilityLabel={t.phone} value={form.phone} onChangeText={phone=>setForm(f=>({...f,phone}))} keyboardType="phone-pad" maxLength={30} style={ui.fieldControl}/></FormField>
    <AgendaButton variant="primary" busy={busy} disabled={busy} label={t.save} onPress={()=>void save()}/>
    <AgendaButton label={t.cancel} disabled={busy} onPress={()=>{setEditing(false);setErrors({});}}/>
   </>:<InfoList rows={[[t.email,o.email||t.none],[t.phone,o.phone||t.none],[t.language,o.language]]}/>}
   <SectionLabel title={t.invoices}/>
   {editable&&offered.includes('credit_card')&&<AgendaButton label={savedCardMessages[language].manage} onPress={()=>router.push('/organization-cards')}/>}
   {paymentCheck&&<Notice tone={paymentCheck.paid?'success':'info'} text={paymentCheck.message}/>}
   {inv.data?.subscription_status==='suspended'?<Notice tone="danger" text={t.suspended}/>:inv.data?.subscription_status==='past_due'?<Notice tone="warning" text={t.pastDue}/>:null}
   {inv.isPending?<SkeletonList rows={2}/>:inv.isError&&!inv.data?<ErrorState message={t.invoicesError} language={language} onRetry={()=>void inv.refetch()}/>:!inv.data?.results.length?<Notice tone="neutral" text={t.noInvoices}/>:<>
    <View style={billingStyles.invoice}>
     {inv.data.results.map(row=>{
      const status=invoiceState(row);
      const payable=openInvoices.includes(row);
      const selected=payable&&!row.card_payment_pending&&selection?.id===row.id&&offered.includes(selection.method)?selection.method:null;
      return <View key={row.id} style={billingStyles.invoiceRow}>
       <View style={billingStyles.invoiceHeader}>
        <View style={billingStyles.invoiceIdentity}>
         <Text style={type.recordTitle}>{payment.invoice} {row.number}</Text>
         <Text style={type.meta}>{t.due} {dateLabel(row.due_date)}</Text>
         <Text style={[type.recordTitle,type.numeric]}>{money(payable?row.balance:row.total)}</Text>
         <StatusPill label={stateLabel[status]} tone={status==='overdue'?'danger':status==='paid'?'success':status==='open'?'warning':'neutral'}/>
        </View>
        {payable&&!row.card_payment_pending&&<View style={billingStyles.actions}>
         <Text style={type.meta}>{payment.column}</Text>
         <View style={billingStyles.actionRow}>
          {paymentActions.map(({method,icon,label})=><Pressable key={method} accessibilityRole="button"
            accessibilityLabel={`${label} · ${row.number}`} accessibilityState={{expanded:selected===method}}
            onPress={()=>setSelection(selected===method?null:{id:row.id,method})}
            style={({pressed})=>[billingStyles.action,selected===method&&billingStyles.actionSelected,pressed&&{opacity:0.7}]}>
             <HomeIcon name={icon} size={19} color={colors.primary}/>
           </Pressable>)}
         </View>
         {!paymentActions.length&&<Text style={type.caption}>{payment.noMethods}</Text>}
        </View>}
       </View>
       {row.card_payment_pending&&<Notice tone="info" text={savedCardMessages[language].pending}/>}
       {selected==='credit_card'?<SavedCardPayment key={row.id} invoiceId={row.id} amount={money(row.balance)} expectedAmount={row.balance} canManage={editable} onPaid={()=>void checkPayment()}/>:
        !!selected&&<InvoicePaymentOptions key={`${row.id}:${selected}`} invoiceId={row.id} offered={offered} singleMethod={selected}/>}
      </View>;
     })}
    </View>
    {!!openInvoices.length&&<AgendaButton label={payment.check} busy={inv.isFetching} disabled={inv.isFetching} onPress={()=>void checkPayment()}/>}
   </>}
   {editable&&o.subscription?.status==='trialing'&&<AgendaButton variant="primary" label={onboardingMessages[language].subscribeNow} onPress={()=>router.push('/subscribe')}/>}
   <SectionLabel title={t.segments}/>
   {price?.lines.length?<>
    <InfoList rows={[...price.lines.map(line=>[[line.name,line.tier_label].filter(Boolean).join(' · ')||'—',line.on_request?t.quote:`${money(line.total)}${t.perMonth}`] as [string,string]),
     ...(Number(price.discount_total)>0?[[t.gross,`${money(price.gross)}${t.perMonth}`],[t.discounts,`− ${money(price.discount_total)}`]] as [string,string][]:[]),
     [t.total,`${money(price.total)}${t.perMonth}`]]}/>
    {o.subscription?.billing_cycle==='yearly'&&<Notice tone="neutral" text={t.yearly.replace('{total}',money(Number(price.total)*12))}/>}
    {priceDiscounts(price,t.wholeSubscription).length?<InfoList rows={priceDiscounts(price,t.wholeSubscription).map(row=>[`${row.description} · ${row.scope}`,`− ${money(row.amount)}`] as [string,string])}/>:<Notice tone="neutral" text={t.noDiscounts}/>}
   </>:o.subscription?.items.length?<InfoList rows={o.subscription.items.map(i=>[[i.segment_name,i.tier_label].filter(Boolean).join(' · ')||'—',`${money(i.final_monthly_price)}${t.perMonth}`] as [string,string])}/>:<Notice tone="neutral" text={t.noSegments}/>}
   {editable?<>
    <FormField label={t.coupon} error={couponError||undefined}><TextInput accessibilityLabel={t.coupon} value={coupon} onChangeText={value=>{setCoupon(value);setCouponError('');}} placeholder={t.couponPlaceholder} autoCapitalize="characters" autoCorrect={false} maxLength={40} style={ui.fieldControl} editable={!couponBusy}/></FormField>
    <AgendaButton label={t.couponApply} busy={couponBusy} disabled={couponBusy||!coupon.trim()} onPress={()=>void applyCoupon()}/>
   </>:<Notice tone="neutral" text={t.couponAdminOnly}/>}
   {!!o.contacts.length&&<><SectionLabel title={t.contacts}/><InfoList rows={o.contacts.map(c=>[String(c.label??c.tipo??c.kind??'—'),String(c.value??c.valor??'—')] as [string,string])}/></>}
   {!!o.addresses.length&&<><SectionLabel title={t.addresses}/><InfoList rows={o.addresses.map((a,i)=>[String((a as Record<string,unknown>).label??i+1),addressLine(a as Record<string,unknown>)||t.none] as [string,string])}/></>}
   {(editable&&!editing||(user&&(canReadTeam(user)||canManageBackup(user.access.role))))&&<><SectionLabel title={t.edit}/><ActionGroup>
    {editable&&!editing&&<ActionRow label={t.edit} icon={<HomeIcon name="home" size={20} color={colors.primary}/>} onPress={()=>{setForm({name:o.name,email:o.email??'',phone:o.phone??''});setNotice(null);setEditing(true);}}/>}
    {user&&canReadTeam(user)&&<ActionRow label={t.team} icon={<HomeIcon name="group" size={20} color={colors.primary}/>} onPress={()=>router.push('/team')}/>}
    {user&&canManageBackup(user.access.role)&&<ActionRow label={backupMessages[language].open} icon={<HomeIcon name="box" size={20} color={colors.primary}/>} onPress={()=>router.push('/backup')}/>}
   </ActionGroup></>}
   <WebFallback hint={t.webHint} label={t.web} failed={linkFailed?w.failedLink:undefined} onPress={()=>{setLinkFailed(false);void openWeb().catch(()=>setLinkFailed(true));}}/>
  </>}
 </ScrollView></WorkspaceShell>;
}

const billingStyles=StyleSheet.create({
 invoice:{borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.lg,backgroundColor:colors.surface,overflow:'hidden'},
 invoiceRow:{padding:space.md,gap:space.sm,borderBottomWidth:1,borderColor:colors.borderSoft},
 invoiceHeader:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-start',justifyContent:'space-between',gap:space.sm},
 invoiceIdentity:{flexGrow:1,flexShrink:1,flexBasis:120,alignItems:'flex-start',gap:space.xs},
 actions:{alignItems:'flex-end',gap:space.xs,maxWidth:'100%'},
 actionRow:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-end',gap:space.xs},
 action:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',borderRadius:radius.sm,borderWidth:1,borderColor:colors.inputBorder,backgroundColor:colors.surface},
 actionSelected:{borderColor:colors.primary,backgroundColor:colors.primarySoft},
});
