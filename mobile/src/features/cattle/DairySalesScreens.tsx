import {useCallback,useRef,useState} from 'react';
import {Alert,FlatList,KeyboardAvoidingView,Platform,Pressable,RefreshControl,ScrollView,Text,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {randomUUID} from 'expo-crypto';
import {useAuth} from '../auth/AuthProvider';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {WorkspaceShell} from '../workspace/WorkspaceShell';
import {workspaceMessages} from '../workspace/messages';
import {AgendaButton,FormField,styles as ui} from '../agenda/ui';
import {colors,space,touchTarget} from '../../theme/tokens';
import {DateStepper,EmptyState,ErrorState,FilterChips,HeaderAction,IconTile,ListFooter,ListRow,MetricGrid,Notice,PickerModal,ScreenIntro,SearchBar,SkeletonList,localToday,mobileStyles as ms} from '../../components/mobile';
import {useInfinitePages} from '../../components/mobile/useInfinitePages';
import {DairyIcon} from './DairyIcon';
import type {CattleAnimal} from './contracts';
import {canReadCattleSales,canSellCattle} from './saleContracts';
import {dairySaleCommandSchema,dairySaleReasons,dairySalesMessages,fill,parseSaleAmount,type DairySale,type DairySaleCommand,type DairySaleReason,type DairySalesPage} from './dairySales';
import {draftStore,useDraftScope} from '../drafts/useLocalDraft';
import {notifyDrafts} from '../drafts/store';
import {submitOrQueue} from '../offline/submitOrQueue';
import {outboxMessages} from '../offline/outboxMessages';

const money=(v:number|string|null|undefined,language:string)=>v==null?'—':new Intl.NumberFormat(language,{style:'currency',currency:'BRL'}).format(Number(v));
const day=(v:string,language:string)=>new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${v}T12:00:00Z`));
const flat=(v:unknown):string[]=>typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(flat):v&&typeof v==='object'?Object.values(v).flatMap(flat):[];

/** Pecuária leiteira › Vendas de animais: indicators, new sale and history (same API as the web). */
export function DairySalesScreen(){
 const {state,controller,language}=useAuth();const {farm}=useWorkspace();const router=useRouter();const client=useQueryClient();
 const t=dairySalesMessages[language],w=workspaceMessages[language];
 const allowed=state.status==='signedIn'&&canReadCattleSales(state.session.user);
 const writable=state.status==='signedIn'&&canSellCattle(state.session.user)&&!state.offline;
 const [search,setSearch]=useState('');const [message,setMessage]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const list=useInfinitePages<DairySale>({queryKey:['dairy-sales','infinite',farm?.id,search],enabled:allowed,fetchPage:(page,signal)=>controller.dairySales({farm:farm?.id,search,page},signal)});
 const {refetch}=list;useFocusEffect(useCallback(()=>{if(allowed)void refetch();},[allowed,refetch]));
 const totals=(list.data?.pages[0] as DairySalesPage|undefined)?.totals;
 const remove=(sale:DairySale)=>{
  const run=async()=>{
   if(busy)return;setBusy(true);setError('');setMessage('');
   try{await controller.deleteDairySale(sale.id);setMessage(t.deleted);for(const key of ['dairy-sales','cattle-list','dairy-overview'])void client.invalidateQueries({queryKey:[key]});}
   catch(reason){setError(isAxiosError(reason)?flat(reason.response?.data?.error?.detail??reason.response?.data).join(' ').slice(0,500)||w.error:w.error);}
   finally{setBusy(false);}
  };
  const body=`${sale.name||sale.identifier} · ${sale.identifier} · ${money(sale.amount,language)}\n${t.deleteBody}`;
  if(Platform.OS==='web'){if(window.confirm(`${t.deleteTitle}\n${body}`))void run();}
  else Alert.alert(t.deleteTitle,body,[{text:t.cancel,style:'cancel'},{text:t.delete,style:'destructive',onPress:()=>void run()}]);
 };
 const header=<View style={ms.header}>
  <ScreenIntro title={t.title} subtitle={farm?.name??t.subtitle} action={state.status==='signedIn'&&canSellCattle(state.session.user)?<HeaderAction label={t.newSale} onPress={()=>router.push({pathname:'/cattle/[production]/dairy-sale',params:{production:'dairy'}})}/>:undefined}/>
  <MetricGrid columns={2} items={[{label:t.animals,value:totals?String(totals.animals):'—'},{label:t.total,value:money(totals?.value,language)},{label:t.average,value:money(totals?.average,language)},{label:t.month,value:money(totals?.month,language)}]}/>
  {state.status==='signedIn'&&state.offline&&<Notice text={outboxMessages[language].offlineNote}/>}
  {!!message&&<Notice tone="success" text={message}/>}
  {!!error&&<Notice tone="danger" text={error}/>}
  <Text accessibilityRole="header" style={ui.title}>{t.history}{list.count!=null?` · ${list.count}`:''}</Text>
  <Text style={ui.muted}>{t.historyHint}</Text>
  <SearchBar value={search} onChange={setSearch} placeholder={t.search} language={language}/>
 </View>;
 return <WorkspaceShell active="dairy" title={t.title} onBack={()=>router.canGoBack()?router.back():router.replace({pathname:'/cattle/[production]',params:{production:'dairy'}})}>{!allowed?<View style={ms.list}><EmptyState title={w.noAccess}/></View>:
  <FlatList<DairySale> data={list.rows} keyExtractor={row=>row.id} contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled" ListHeaderComponent={header} onEndReached={list.loadMore} onEndReachedThreshold={0.4}
   refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={()=>void list.refresh()} tintColor={colors.primary} colors={[colors.primary]}/>}
   renderItem={({item})=><View style={{gap:4}}>
    <ListRow meta={`${day(item.date,language)} · ${[item.lot,item.farm_name].filter(Boolean).join(' · ')}`} title={`${item.name||item.identifier}${item.name?` · ${item.identifier}`:''}`}
     subtitle={[item.category,item.reason?`${t.reasonLabel}: ${item.reason}`:'',item.buyer,item.weight_kg?`${Number(item.weight_kg).toLocaleString(language,{maximumFractionDigits:1})} kg`:''].filter(Boolean).join(' · ')}
     value={money(item.amount,language)} valueCaption={t.heads} leading={<IconTile tone="brand"><DairyIcon name="cow" size={20} color={colors.primary}/></IconTile>}/>
    {writable&&<Pressable accessibilityRole="button" accessibilityLabel={`${t.delete} · ${item.identifier}`} disabled={busy} onPress={()=>remove(item)} hitSlop={8}
     style={{alignSelf:'flex-end',minHeight:touchTarget,justifyContent:'center',paddingHorizontal:space.md}}><Text style={{color:colors.danger,fontSize:14,fontWeight:'700'}}>{t.delete}</Text></Pressable>}
   </View>}
   ListEmptyComponent={list.isPending?<SkeletonList/>:list.isError?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:<EmptyState title={search?t.emptySearch:t.empty}/>}
   ListFooterComponent={list.rows.length?<ListFooter loading={list.isFetchingNextPage} end={!list.hasNextPage} language={language}/>:undefined}/>}
 </WorkspaceShell>;
}

/** New sale: animals (several at once), date, buyer, reason, total value split evenly, note; review before sending. */
export function DairySaleFormScreen(){
 const {state,controller,language}=useAuth();const {farm}=useWorkspace();const router=useRouter();const client=useQueryClient();
 const scope=useDraftScope();const [queued,setQueued]=useState(false);
 const t=dairySalesMessages[language],w=workspaceMessages[language];
 const allowed=state.status==='signedIn'&&canSellCattle(state.session.user);
 const online=state.status==='signedIn'&&!state.offline;
 const [animals,setAnimals]=useState<CattleAnimal[]>([]);const [picking,setPicking]=useState(false);const [search,setSearch]=useState('');
 const [date,setDate]=useState(localToday());const [buyer,setBuyer]=useState('');const [reason,setReason]=useState<DairySaleReason>('normal');const [reasonOther,setReasonOther]=useState('');
 const [amount,setAmount]=useState('');const [notes,setNotes]=useState('');
 const [review,setReview]=useState<DairySaleCommand>();const [busy,setBusy]=useState(false);const [saved,setSaved]=useState(false);const [error,setError]=useState('');
 const key=useRef(randomUUID());const lock=useRef(false);
 const value=Number(parseSaleAmount(amount)||0);
 const pick=useInfinitePages<CattleAnimal>({queryKey:['dairy-sale-animals','infinite',farm?.id,search],enabled:picking,fetchPage:(page,signal)=>controller.cattleList({production:'dairy',kind:'animals',farm:farm?.id,search,status:'active',page},signal) as Promise<{results:CattleAnimal[];next:string|null;count:number}>});
 const toggle=(row:CattleAnimal)=>{setReview(undefined);setAnimals(current=>current.some(item=>item.id===row.id)?current.filter(item=>item.id!==row.id):current.length>=50?current:[...current,row]);};
 function prepare(){
  setError('');
  if(!animals.length){setError(t.needAnimals);return;}
  const total=parseSaleAmount(amount);
  if(!total){setError(t.needAmount);return;}
  if(reason==='other'&&!reasonOther.trim()){setError(t.needReason);return;}
  const command=dairySaleCommandSchema.safeParse({animals:animals.map(row=>row.id),date,buyer,reason,reason_other:reason==='other'?reasonOther:'',amount:total,notes,request_key:key.current});
  if(!command.success){setError(t.needAmount);return;}
  setReview(command.data);
 }
 async function send(){
  if(!review||lock.current||(!online&&!scope))return;
  lock.current=true;setBusy(true);setError('');
  try{
   const command={path:'livestock/cattle/dairy-sales/',key:review.request_key,params:{},body:review,label:t.newSale,invalidate:['dairy-sales','cattle-list','dairy-overview','cattle-sales']};
   const outcome=await submitOrQueue({controller,store:draftStore,scope,command,route:{pathname:'/cattle/[production]/sales',params:{production:'dairy'},farm:farm?{id:farm.id,name:farm.name}:null},send:()=>controller.sendCommand(command)});
   if(outcome.kind==='queued'){setQueued(true);notifyDrafts();}
   setSaved(true);
   for(const k of ['dairy-sales','cattle-list','dairy-overview','cattle-sales'])void client.invalidateQueries({queryKey:[k]});
  }catch(reason){
   const status=isAxiosError(reason)?reason.response?.status:undefined;
   if(status&&status<500)setError(flat(isAxiosError(reason)?reason.response?.data?.error?.detail??reason.response?.data:'').join(' ').slice(0,500)||w.error);
   else setError(t.uncertain);
  }finally{lock.current=false;setBusy(false);}
 }
 const back=()=>{if(busy)return;if(router.canGoBack())router.back();else router.replace({pathname:'/cattle/[production]/sales',params:{production:'dairy'}});};
 const disabled=busy||saved||(!online&&!scope);
 return <WorkspaceShell active="dairy" title={t.newTitle} onBack={back}>{!allowed?<View style={ms.list}><EmptyState title={w.noAccess}/></View>:
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
   <ScreenIntro title={t.newTitle} subtitle={farm?.name??t.newHint}/>
   {saved?<><Notice tone="success" text={queued?outboxMessages[language].queued:t.saved}/><AgendaButton label={t.back} variant="primary" onPress={back}/></>:review?<>
    <Text accessibilityRole="header" style={ui.title}>{t.review}</Text>
    <View style={ui.card}>
     <Text style={ui.body}>{animals.map(row=>row.identifier).join(', ')}</Text>
     <Text style={ui.body}>{t.date} · {day(review.date,language)}</Text>
     {!!review.buyer&&<Text style={ui.body}>{review.buyer}</Text>}
     <Text style={ui.body}>{t.reason} · {review.reason==='other'?review.reason_other:t.reasons[review.reason]}</Text>
     <Text style={ui.title}>{animals.length>1?fill(t.amountAverage,{total:money(value,language),average:money(value/animals.length,language)}):fill(t.amountTotal,{total:money(value,language)})}</Text>
     {!!review.notes&&<Text style={ui.muted}>{review.notes}</Text>}
    </View>
    <AgendaButton label={t.edit} disabled={busy} onPress={()=>setReview(undefined)}/>
    <AgendaButton label={t.submit} variant="primary" busy={busy} disabled={disabled} onPress={()=>void send()}/>
   </>:<>
    <FormField label={t.choose}><View style={{gap:space.sm}}>
     {!!animals.length&&<Text style={ui.muted}>{fill(t.selected,{count:animals.length})}: {animals.map(row=>row.identifier).join(', ')}</Text>}
     <AgendaButton label={t.chooseAnimals} disabled={disabled} onPress={()=>setPicking(true)}/>
    </View></FormField>
    <FormField label={t.date}><DateStepper value={date} max={localToday()} onChange={value=>{setReview(undefined);setDate(value);}} language={language}/></FormField>
    <FormField label={t.buyer}><TextInput value={buyer} onChangeText={setBuyer} maxLength={200} editable={!disabled} accessibilityLabel={t.buyer} style={ui.fieldControl}/></FormField>
    <FilterChips label={t.reason} value={reason} onChange={setReason} options={dairySaleReasons.map(value=>({value,label:t.reasons[value]}))}/>
    {reason==='other'&&<FormField label={t.reasonOther}><TextInput value={reasonOther} onChangeText={setReasonOther} maxLength={200} editable={!disabled} accessibilityLabel={t.reasonOther} style={ui.fieldControl}/></FormField>}
    <FormField label={t.amount}><TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={16} editable={!disabled} accessibilityLabel={t.amount} placeholder="3.500,00" style={ui.fieldControl}/></FormField>
    {value>0&&<Text style={[ui.body,{fontVariant:['tabular-nums']}]}>{animals.length>1?fill(t.amountAverage,{total:money(value,language),average:money(value/animals.length,language)}):fill(t.amountTotal,{total:money(value,language)})}</Text>}
    <FormField label={t.notes}><TextInput value={notes} onChangeText={setNotes} maxLength={1500} editable={!disabled} multiline accessibilityLabel={t.notes} style={[ui.fieldControl,{minHeight:80,textAlignVertical:'top'}]}/></FormField>
    <AgendaButton label={t.review} variant="primary" disabled={disabled} onPress={prepare}/>
   </>}
   {!online&&<Notice text={outboxMessages[language].offlineNote}/>}
   {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
  </ScrollView></KeyboardAvoidingView>}
  {picking&&<PickerModal<CattleAnimal> title={t.chooseAnimals} language={language} onClose={()=>setPicking(false)} search={search} onSearch={setSearch} searchPlaceholder={t.animalsSearch} list={pick} keyExtractor={row=>row.id}
   emptyLabel={t.noAnimals} errorLabel={w.error} header={<AgendaButton label={`${t.done} · ${fill(t.selected,{count:animals.length})}`} variant="primary" onPress={()=>setPicking(false)}/>}
   renderItem={row=><ListRow meta={[row.category,row.batch_code,row.farm_name].filter(Boolean).join(' · ')} title={`${row.identifier}${row.name?` · ${row.name}`:''}`} selected={animals.some(item=>item.id===row.id)}
    accessibilityLabel={row.identifier} leading={<IconTile tone={animals.some(item=>item.id===row.id)?'brand':'neutral'}><DairyIcon name="cow" size={20} color={colors.primary}/></IconTile>} onPress={()=>toggle(row)}/>}/>}
 </WorkspaceShell>;
}
