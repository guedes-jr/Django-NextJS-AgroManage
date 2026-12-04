import {useCallback,useRef,useState,type ComponentRef} from 'react';
import {Linking,Pressable,RefreshControl,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {WorkspaceShell} from '../workspace/WorkspaceShell';
import {SettingsBanner} from '../workspace/SettingsBanner';
import {workspaceMessages} from '../workspace/messages';
import {AgendaButton,FormField,StatusPill,styles as ui} from '../agenda/ui';
import {HomeIcon} from '../home/HomeIcon';
import {parseApiUrl} from '../../config/environment';
import {colors,radius,space,type} from '../../theme/tokens';
import {ActionGroup,ActionRow,EmptyState,ErrorState,InfoList,MetricGrid,Notice,SectionLabel,SkeletonList,WebFallback,mobileStyles as ms} from '../../components/mobile';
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
 const [detailsOpen,setDetailsOpen]=useState(false);
 const [selection,setSelection]=useState<{id:string;method?:PaymentMethod}|null>(null);
 const [showHistory,setShowHistory]=useState(false);
 const stateLabel:Record<InvoiceState,string>={open:t.openLabel,overdue:t.overdueLabel,paid:t.paidLabel,void:t.voidLabel};
 const dateLabel=(v:string)=>new Date(`${v}T12:00:00`).toLocaleDateString(language);
 const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
 const subscriptionPosition=useRef(0);
 const paymentPosition=useRef(0);
 const [editing,setEditing]=useState(false);const [form,setForm]=useState({name:'',email:'',phone:'',document:''});const [errors,setErrors]=useState<{name?:string;email?:string}>({});const [busy,setBusy]=useState(false);const [notice,setNotice]=useState<{text:string;ok:boolean}|null>(null);const [refreshing,setRefreshing]=useState(false);const [linkFailed,setLinkFailed]=useState(false);
 const o=q.data;const price=o?.subscription?.price??null;
 const primaryAddress=o?.addresses.find(address=>address.is_main===true)??o?.addresses[0];
 const addressText=primaryAddress?addressLine(primaryAddress):o?.address;
 const beginEdit=()=>{
  if(!o||!editable)return;
  setForm({name:o.name,email:o.email??'',phone:o.phone??'',document:o.document??''});
  setNotice(null);setEditing(true);
 };
 const openMap=async()=>{
  if(!addressText)return;
  try{await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`);}
  catch{setNotice({text:w.failedLink,ok:false});}
 };
 const months=o?.subscription?.billing_cycle==='yearly'?12:1;
 const subscriptionStates:Record<string,string>={active:t.stateActive,trialing:t.stateTrialing,past_due:t.statePastDue,suspended:t.stateSuspended,cancelled:t.stateCancelled};
 const hasDetails=!!(price?.lines.length||o?.subscription?.items.length);
 const openInvoices=inv.data?.results.filter(row=>(row.status==='open'||row.status==='overdue')&&Number(row.balance)>0)
  .sort((a,b)=>a.due_date.localeCompare(b.due_date))??[];
 const history=inv.data?.results.filter(row=>!openInvoices.includes(row))??[];
 const selectedInvoice=openInvoices.find(row=>row.id===selection?.id)??openInvoices[0];
 const renewal=o?.subscription?.current_period_ends_at&&['active','past_due'].includes(o.subscription.status??'')
  ?new Date(o.subscription.current_period_ends_at).toLocaleDateString(language):null;
 const offered=o?.subscription?.payment_methods?enabledPaymentMethods(o.subscription):[];
 const payment=billingMessages[language];
 const cardsCopy=savedCardMessages[language];
 const paymentMethods=[
  {method:'pix',icon:'qr',label:payment.pix},
  {method:'boleto',icon:'printer',label:payment.boleto},
  {method:'credit_card',icon:'card',label:payment.card},
 ] as const;
 const paymentActions=paymentMethods.filter(({method})=>offered.includes(method));
 const selectedMethod=selectedInvoice&&selectedInvoice.id===selection?.id&&selection.method&&offered.includes(selection.method)?selection.method:null;
 const methodLabels:Record<PaymentMethod,string>={pix:payment.pix,boleto:payment.boleto,credit_card:payment.card};
 const [paymentCheck,setPaymentCheck]=useState<{message:string;paid:boolean}|null>(null);
 const [generating,setGenerating]=useState(false);const [generateError,setGenerateError]=useState('');
 const [documentNeeded,setDocumentNeeded]=useState(false);
 /** The charge needs the CPF/CNPJ of the organization or of its responsible: check it before opening the method. */
 const pickMethod=(id:string,method?:PaymentMethod)=>{
  if(method&&inv.data?.missing_document){setDocumentNeeded(true);setSelection({id});return false;}
  setDocumentNeeded(false);setSelection({id,method});return true;
 };
 const fillText=(text:string,values:Record<string,string>)=>Object.entries(values).reduce((acc,[key,value])=>acc.split(`{${key}}`).join(value),text);
 /** Generate the next cycle invoice now (paying in advance); the gateway charge is created only when a method is chosen. */
 const generateCharge=async()=>{
  if(generating)return;setGenerating(true);setGenerateError('');
  try{const created=await controller.generateAdvanceInvoice();await inv.refetch();setSelection({id:created.id});}
  catch(err){const detail=isAxiosError(err)&&err.response&&err.response.status<500?(err.response.data as {detail?:unknown;error?:{detail?:unknown}}|undefined):undefined;
   const text=typeof detail?.detail==='string'?detail.detail:typeof detail?.error?.detail==='string'?detail.error.detail:'';setGenerateError(text||t.advanceError);}
  finally{setGenerating(false);}
 };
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
 const money=(v:string|number|null|undefined)=>v==null?'—':new Intl.NumberFormat(language,{style:'currency',currency:price?.currency||'BRL'}).format(Number(v));
 const cycleMoney=(value:string|number)=>money(Number(value)*months);
 const save=async()=>{if(busy)return;const e={name:form.name.trim().length<2?t.errName:undefined,email:form.email.trim()&&!/^\S+@\S+\.\S+$/.test(form.email.trim())?t.errEmail:undefined};setErrors(e);if(e.name||e.email)return;setBusy(true);setNotice(null);
  try{await controller.updateOrganization({name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim(),document:form.document.trim()});setEditing(false);setNotice({text:t.saved,ok:true});void client.invalidateQueries({queryKey:['organization-settings']});void refetch();}
  catch(err){const data=isAxiosError(err)&&err.response?.data&&typeof err.response.data==='object'?Object.values(err.response.data as Record<string,unknown>).flat().filter(x=>typeof x==='string').join(' '):'';setNotice({text:data||t.failed,ok:false});}
  finally{setBusy(false);}};
 return <WorkspaceShell active="settings" title={t.title}><ScrollView ref={scroll} contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async()=>{setRefreshing(true);try{await Promise.all([refetch(),inv.refetch()]);}finally{setRefreshing(false);}}} tintColor={colors.primary} colors={[colors.primary]}/>}>
  {!allowed?<EmptyState title={w.noAccess}/>:q.isPending?<SkeletonList rows={3}/>:q.isError||!o?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:<>
   <SettingsBanner title={o.name} subtitle={t.subtitle} icon="home" rural/>
   <View style={organizationStyles.summary}>
    <MetricGrid columns={2} items={[{label:t.status,value:o.status_display||'—'},{label:t.currentPlan,value:o.subscription?.plan_name||o.plan_display||'—'}]}/>
    {!!renewal&&<InfoList rows={[[t.renewal,renewal]]}/>}
    {o.subscription&&<AgendaButton label={t.manageSubscription} onPress={()=>scroll.current?.scrollTo({y:subscriptionPosition.current,animated:true})}/>}
   </View>
   {notice&&<Notice tone={notice.ok?'success':'danger'} text={notice.text}/>}
   <View style={organizationStyles.profile}>
    <View style={organizationStyles.heading}><SectionLabel title={t.farmProfile}/>
     {editable&&!editing&&<AgendaButton label={t.edit} onPress={beginEdit}/>}
    </View>
    {editing?<>
     <View style={organizationStyles.fields}>
      <FormField label={t.name} error={errors.name}><TextInput accessibilityLabel={t.name} value={form.name} onChangeText={name=>setForm(f=>({...f,name}))} maxLength={255} style={ui.fieldControl} editable={!busy}/></FormField>
      <FormField label={t.document}><TextInput accessibilityLabel={t.document} value={form.document} onChangeText={document=>setForm(f=>({...f,document}))} keyboardType="number-pad" maxLength={20} style={ui.fieldControl} editable={!busy}/></FormField>
      <FormField label={t.email} error={errors.email}><TextInput accessibilityLabel={t.email} value={form.email} onChangeText={email=>setForm(f=>({...f,email}))} keyboardType="email-address" autoCapitalize="none" maxLength={254} style={ui.fieldControl} editable={!busy}/></FormField>
      <FormField label={t.phone}><TextInput accessibilityLabel={t.phone} value={form.phone} onChangeText={phone=>setForm(f=>({...f,phone}))} keyboardType="phone-pad" maxLength={30} style={ui.fieldControl} editable={!busy}/></FormField>
     </View>
     <View style={organizationStyles.actions}>
      <AgendaButton label={t.cancel} disabled={busy} onPress={()=>{setEditing(false);setErrors({});}}/>
      <AgendaButton variant="primary" busy={busy} disabled={busy} label={t.save} onPress={()=>void save()}/>
     </View>
    </>:<>
     <InfoList rows={[[t.document,o.document||t.none],[t.email,o.email||t.none],[t.phone,o.phone||t.none],[t.language,o.language]]}/>
     {addressText&&<><InfoList rows={[[t.addresses,addressText]]}/><AgendaButton label={t.viewMap} onPress={()=>void openMap()}/></>}
    </>}
    <MetricGrid columns={2} items={[{label:t.farms,value:String(o.farms_count??'—')},{label:t.storage,value:o.storage_used!=null?new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(o.storage_used):'—',unit:'MB'}]}/>
   </View>
   <View style={organizationStyles.quickAccess}>
    <Text accessibilityRole="header" style={[type.sectionTitle,{color:colors.surface}]}>{t.quickAccess}</Text>
    <ActionGroup>
     {user&&canReadTeam(user)&&<ActionRow label={t.team} icon={<HomeIcon name="group" size={20} color={colors.primary}/>} onPress={()=>router.push('/team')}/>}
     {user&&canManageBackup(user.access.role)&&<ActionRow label={backupMessages[language].open} icon={<HomeIcon name="box" size={20} color={colors.primary}/>} onPress={()=>router.push('/backup')}/>}
     <ActionRow label={w.profile} icon={<HomeIcon name="home" size={20} color={colors.primary}/>} onPress={()=>router.push('/profile')}/>
     <ActionRow label={t.billingHelp} icon={<HomeIcon name="heart" size={20} color={colors.primary}/>} onPress={()=>router.push('/support')}/>
    </ActionGroup>
   </View>
   {o.subscription&&<SettingsBanner title={t.wholeSubscription} subtitle={t.planPayments} icon="card" rural
    onLayout={event=>{subscriptionPosition.current=event.nativeEvent.layout.y;}}/>}
   {o.subscription&&<View style={billingStyles.overview}>
    <View style={billingStyles.overviewItem}>
     <View style={billingStyles.metricIcon}><HomeIcon name="shield" size={19} color={colors.primary}/></View>
     <View style={billingStyles.metricText}><Text style={type.meta}>{t.status}</Text><Text style={type.recordTitle}>{subscriptionStates[o.subscription.status??'']??'—'}</Text></View>
    </View>
    {!!renewal&&<View style={billingStyles.overviewItem}>
     <View style={billingStyles.metricIcon}><HomeIcon name="agenda" size={19} color={colors.primary}/></View>
     <View style={billingStyles.metricText}><Text style={type.meta}>{t.renewal}</Text><Text style={type.recordTitle}>{renewal}</Text></View>
    </View>}
    <View style={billingStyles.overviewItem}>
     <View style={billingStyles.metricIcon}><HomeIcon name="wallet" size={19} color={colors.primary}/></View>
     <View style={billingStyles.metricText}><Text style={type.meta}>{months===12?t.annualAmount:t.total}</Text><Text style={[type.recordTitle,type.numeric]}>{price?cycleMoney(price.total):'—'}</Text></View>
    </View>
   </View>}
   <SectionLabel title={t.dashboardInvoices}/>
   {o.subscription&&<View style={billingStyles.nextPayment}>
    <View style={billingStyles.nextSummary}>
     <Text style={type.meta}>{months===12?t.nextAnnual:t.nextMonthly}</Text>
     <Text style={[type.recordTitle,type.numeric]}>{price?cycleMoney(price.total):'—'}</Text>
     {price&&Number(price.discount_total)>0&&<Text style={[type.caption,{color:colors.success}]}>{t.discounts} − {cycleMoney(price.discount_total)}</Text>}
    </View>
    {hasDetails&&<Pressable accessibilityRole="button" accessibilityState={{expanded:detailsOpen}}
     accessibilityLabel={detailsOpen?t.hideSegments:t.showSegments} onPress={()=>setDetailsOpen(value=>!value)}
     style={[billingStyles.action,detailsOpen&&billingStyles.actionSelected]}>
     <HomeIcon name="search" size={19} color={colors.primary}/>
    </Pressable>}
   </View>}
   {detailsOpen&&hasDetails&&<>
   <SectionLabel title={t.segments}/>
   {price?.lines.length?<>
    <InfoList rows={[...price.lines.map(line=>[[line.name,line.tier_label].filter(Boolean).join(' · ')||'—',line.on_request?t.quote:cycleMoney(line.total)] as [string,string]),
     ...(Number(price.discount_total)>0?[[t.gross,cycleMoney(price.gross)],[t.discounts, `− ${cycleMoney(price.discount_total)}`]] as [string,string][]:[]),
     [t.cycleTotal,cycleMoney(price.total)]]}/>
    {priceDiscounts(price,t.wholeSubscription).length?<InfoList rows={priceDiscounts(price,t.wholeSubscription).map(row=>[`${row.description} · ${row.scope}`, `− ${cycleMoney(row.amount)}`] as [string,string])}/>:<Notice tone="neutral" text={t.noDiscounts}/>}
   </>:o.subscription?.items.length?<InfoList rows={o.subscription.items.map(i=>[[i.segment_name,i.tier_label].filter(Boolean).join(' · ')||'—',i.final_monthly_price==null?t.quote:cycleMoney(i.final_monthly_price)] as [string,string])}/>:<Notice tone="neutral" text={t.noSegments}/>}
   </>}
   {inv.data?.next_cycle&&<Text style={type.meta}>{inv.data.next_cycle.automatic&&inv.data.next_cycle.issue_date
    ?fillText(t.nextCycleAutomatic,{date:dateLabel(inv.data.next_cycle.issue_date),start:dateLabel(inv.data.next_cycle.period_start),amount:money(inv.data.next_cycle.total)})
    :fillText(t.nextCycleManual,{start:dateLabel(inv.data.next_cycle.period_start),amount:money(inv.data.next_cycle.total)})}</Text>}
   {inv.data?.subscription_status==='suspended'?<Notice tone="danger" text={t.suspended}/>:inv.data?.subscription_status==='past_due'?<Notice tone="warning" text={t.pastDue}/>:null}
   {inv.isPending?<SkeletonList rows={2}/>:inv.isError&&!inv.data?<ErrorState message={t.invoicesError} language={language} onRetry={()=>void inv.refetch()}/>:<>
    {!!openInvoices.length&&<View style={billingStyles.invoice} accessibilityLabel={t.openInvoices}>
     {openInvoices.map(row=>{
      const status=invoiceState(row);
      const selected=selectedInvoice?.id===row.id;
      return <View key={row.id} style={[billingStyles.invoiceRow,selected&&billingStyles.selectedInvoice]}>
       <Pressable accessibilityRole="button" accessibilityState={{selected}}
        onPress={()=>{if(!selected)setSelection({id:row.id});}}>
        <View style={billingStyles.invoiceHeader}>
         <View style={billingStyles.invoiceIdentity}>
          <Text style={type.recordTitle}>{payment.invoice} {row.number}</Text>
          <Text style={type.meta}>{t.due} {dateLabel(row.due_date)}</Text>
         </View>
         <View style={billingStyles.amount}><Text style={[type.recordTitle,type.numeric]}>{money(row.balance)}</Text>
          <StatusPill label={stateLabel[status]} tone={status==='overdue'?'danger':'warning'}/></View>
        </View>
       </Pressable>
       {!row.card_payment_pending&&!!paymentActions.length&&<View style={billingStyles.actionRow}>
        {paymentActions.map(({method,icon,label})=><Pressable key={method} accessibilityRole="button"
         accessibilityLabel={`${label} · ${row.number}`} accessibilityState={{selected:selected&&selectedMethod===method}}
         onPress={()=>{pickMethod(row.id,method);scroll.current?.scrollTo({y:paymentPosition.current,animated:true});}}
         style={[billingStyles.action,selected&&selectedMethod===method&&billingStyles.actionSelected]}>
          <HomeIcon name={icon} size={19} color={colors.primary}/>
        </Pressable>)}
       </View>}
      </View>;
     })}
    </View>}
    <View style={billingStyles.invoice} onLayout={event=>{paymentPosition.current=event.nativeEvent.layout.y;}}>
     <View style={billingStyles.paymentHeading}>
      <HomeIcon name="wallet" color={colors.surface} size={20}/>
      <View style={{flex:1}}>
       <Text accessibilityRole="header" style={[type.sectionTitle,{color:colors.surface}]}>{t.payPanel}</Text>
       {!!selectedInvoice&&<Text style={[type.meta,{color:colors.surface}]}>{payment.invoice} {selectedInvoice.number} · {money(selectedInvoice.balance)}</Text>}
      </View>
     </View>
     <View style={billingStyles.paymentBody}>
      {selectedInvoice?.card_payment_pending?<Notice tone="info" text={savedCardMessages[language].pending}/>:selectedInvoice?<>
       <View style={billingStyles.actionRow}>
        {paymentActions.map(({method,icon,label})=><Pressable key={method} accessibilityRole="button" accessibilityState={{selected:selectedMethod===method}}
         onPress={()=>pickMethod(selectedInvoice.id,selectedMethod===method?undefined:method)}
         style={({pressed})=>[billingStyles.method,selectedMethod===method&&billingStyles.actionSelected,pressed&&{opacity:0.7}]}>
          <HomeIcon name={icon} size={23} color={billingMethodColor[method]}/><Text style={[type.body,{textAlign:'center'}]}>{label}</Text>
        </Pressable>)}
       </View>
       {!paymentActions.length&&<Text style={type.caption}>{payment.noMethods}</Text>}
       {documentNeeded&&<View style={{gap:8}}>
        <Notice tone="warning" text={t.missingDocument}/>
        {editable&&<AgendaButton label={t.missingDocumentOrganization} onPress={()=>{setDocumentNeeded(false);setForm({name:o?.name??'',email:o?.email??'',phone:o?.phone??'',document:o?.document??''});setEditing(true);scroll.current?.scrollTo({y:0,animated:true});}}/>}
        <AgendaButton label={t.missingDocumentProfile} onPress={()=>router.push('/profile')}/>
       </View>}
       {selectedMethod==='credit_card'?<SavedCardPayment key={selectedInvoice.id} invoiceId={selectedInvoice.id} amount={money(selectedInvoice.balance)}
        expectedAmount={selectedInvoice.balance} canManage={editable} onPaid={()=>void checkPayment()}/>:
        selectedMethod&&<InvoicePaymentOptions key={`${selectedInvoice.id}:${selectedMethod}`} invoiceId={selectedInvoice.id} offered={offered} singleMethod={selectedMethod}/>}
      </>:inv.data?.advance?<View style={{gap:8}}>
       <Text style={type.meta}>{fillText(t.advanceHint,{amount:money(inv.data.advance.total),start:dateLabel(inv.data.advance.period_start),end:dateLabel(inv.data.advance.period_end)})}</Text>
       {!!inv.data.advance.unpriced.length&&<Text style={type.caption}>{fillText(t.advanceUnpriced,{segments:inv.data.advance.unpriced.join(', ')})}</Text>}
       <AgendaButton variant="primary" label={t.advanceButton} busy={generating} disabled={generating} onPress={()=>void generateCharge()}/>
       {!!generateError&&<Notice tone="danger" text={generateError}/>}
      </View>:<Text style={type.meta}>{t.noOpenPayment}</Text>}
     </View>
    </View>
    {(selectedInvoice||(editable&&offered.includes('credit_card')))&&<View style={billingStyles.quickCard}>
     <SectionLabel title={t.quickAccess}/>
     <View style={billingStyles.actionRow}>
      {!!selectedInvoice&&<AgendaButton label={payment.check} busy={inv.isFetching} disabled={inv.isFetching} onPress={()=>void checkPayment()}/>}
      {editable&&offered.includes('credit_card')&&<AgendaButton label={cardsCopy.manage} onPress={()=>router.push('/organization-cards')}/>}
     </View>
    </View>}
    {paymentCheck&&<Notice tone={paymentCheck.paid?'success':'info'} text={paymentCheck.message}/>}
    <View style={billingStyles.securityCard}>
     <HomeIcon name="shield" size={23} color={colors.primary}/>
     <Text style={[type.recordTitle,billingStyles.metricText]}>{cardsCopy.security}</Text>
     <AgendaButton label={cardsCopy.securityAction} onPress={()=>router.push('/profile')}/>
    </View>
    <SectionLabel title={t.paymentHistory}/>
    {history.length?<View style={billingStyles.invoice}>
     {(showHistory?history:history.slice(0,3)).map(row=><View key={row.id} style={billingStyles.invoiceRow}>
      <View style={billingStyles.invoiceHeader}>
       <View style={billingStyles.invoiceIdentity}>
        <Text style={type.recordTitle}>{payment.invoice} {row.number}</Text>
        <Text style={type.meta}>{t.due} {dateLabel(row.due_date)}</Text>
        {!!row.payment_method&&<View style={billingStyles.historyMethod}>
         <HomeIcon name={paymentMethods.find(method=>method.method===row.payment_method)?.icon??'wallet'} size={16} color={billingMethodColor[row.payment_method]}/>
         <Text style={type.meta}>{methodLabels[row.payment_method]}</Text>
        </View>}
        {!!row.notes&&<Text style={type.caption}>{row.notes}</Text>}
       </View>
       <View style={billingStyles.amount}>
        <Text style={[type.recordTitle,type.numeric]}>{money(row.total)}</Text>
        <StatusPill tone={row.status==='paid'?'success':'neutral'} label={row.status==='paid'&&row.paid_at?t.paidOn.replace('{date}',new Date(row.paid_at).toLocaleDateString(language)):stateLabel[invoiceState(row)]}/>
       </View>
      </View>
     </View>)}
    </View>:<Text style={type.meta}>{t.emptyHistory}</Text>}
    {history.length>3&&<AgendaButton label={showHistory?t.hideHistory:t.showHistory} onPress={()=>setShowHistory(value=>!value)}/>}
   </>}
   {o.subscription&&<View style={billingStyles.supportCard}>
    <HomeIcon name="heart" size={25} color={colors.surface}/>
    <AgendaButton label={t.billingHelp} onPress={()=>router.push('/support')}/>
   </View>}
   {editable&&o.subscription?.status==='trialing'&&<AgendaButton variant="primary" label={onboardingMessages[language].subscribeNow} onPress={()=>router.push('/subscribe')}/>}
   {editable?<>
    <FormField label={t.coupon} error={couponError||undefined}><TextInput accessibilityLabel={t.coupon} value={coupon} onChangeText={value=>{setCoupon(value);setCouponError('');}} placeholder={t.couponPlaceholder} autoCapitalize="characters" autoCorrect={false} maxLength={40} style={ui.fieldControl} editable={!couponBusy}/></FormField>
    <AgendaButton label={t.couponApply} busy={couponBusy} disabled={couponBusy||!coupon.trim()} onPress={()=>void applyCoupon()}/>
   </>:<Notice tone="neutral" text={t.couponAdminOnly}/>}
   {!!o.contacts.length&&<><SectionLabel title={t.contacts}/><InfoList rows={o.contacts.map(c=>[String(c.label??c.tipo??c.kind??'—'),String(c.value??c.valor??'—')] as [string,string])}/></>}
   {!!o.addresses.length&&<><SectionLabel title={t.addresses}/><InfoList rows={o.addresses.map((a,i)=>[String((a as Record<string,unknown>).label??i+1),addressLine(a as Record<string,unknown>)||t.none] as [string,string])}/></>}
   <WebFallback hint={t.webHint} label={t.web} failed={linkFailed?w.failedLink:undefined} onPress={()=>{setLinkFailed(false);void openWeb().catch(()=>setLinkFailed(true));}}/>
  </>}
 </ScrollView></WorkspaceShell>;
}

const organizationStyles=StyleSheet.create({
 summary:{padding:space.md,gap:space.sm,borderRadius:radius.lg,backgroundColor:colors.soft},
 profile:{...ui.card,padding:space.md,gap:space.md},
 heading:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:space.sm},
 fields:{gap:space.md},
 actions:{gap:space.sm},
 quickAccess:{padding:space.md,gap:space.sm,borderRadius:radius.lg,backgroundColor:colors.primary},
});

const billingMethodColor:Record<PaymentMethod,string>={pix:'#008475',boleto:colors.primary,credit_card:'#1675b3'};
const billingStyles=StyleSheet.create({
 overview:{flexDirection:'row',flexWrap:'wrap',gap:space.md,padding:space.md,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.md,backgroundColor:colors.soft},
 overviewItem:{flexGrow:1,flexBasis:128,flexDirection:'row',alignItems:'center',gap:space.xs},
 metricText:{flex:1},
 metricIcon:{padding:space.xs,borderRadius:radius.sm,backgroundColor:colors.primarySoft},
 quickCard:{padding:space.md,gap:space.sm,borderRadius:radius.lg,backgroundColor:colors.soft},
 securityCard:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',padding:space.sm,gap:space.sm,borderRadius:radius.md,backgroundColor:colors.primarySoft},
 supportCard:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',padding:space.md,gap:space.sm,borderRadius:radius.lg,backgroundColor:colors.forest},
 historyMethod:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:space.xs},
 paymentHeading:{flexDirection:'row',alignItems:'center',gap:space.sm,padding:space.md,backgroundColor:colors.forest},
 paymentBody:{padding:space.md,gap:space.sm},
 selectedInvoice:{backgroundColor:colors.primarySoft},
 amount:{alignItems:'flex-end',gap:space.xs,maxWidth:'100%'},
 method:{flexGrow:1,flexBasis:104,minHeight:56,padding:space.sm,gap:space.xs,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.inputBorder,borderRadius:radius.sm},
 nextPayment:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:space.sm,padding:space.sm,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.md,backgroundColor:colors.soft},
 nextSummary:{flexGrow:1,flexShrink:1,flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:space.sm},
 invoice:{borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.lg,backgroundColor:colors.surface,overflow:'hidden'},
 invoiceRow:{padding:space.md,gap:space.sm,borderBottomWidth:1,borderColor:colors.borderSoft},
 invoiceHeader:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-start',justifyContent:'space-between',gap:space.sm},
 invoiceIdentity:{flexGrow:1,flexShrink:1,flexBasis:120,alignItems:'flex-start',gap:space.xs},
 actionRow:{flexDirection:'row',flexWrap:'wrap',gap:space.sm},
 action:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',borderRadius:radius.sm,borderWidth:1,borderColor:colors.inputBorder,backgroundColor:colors.surface},
 actionSelected:{borderColor:colors.primary,backgroundColor:colors.primarySoft},
});
