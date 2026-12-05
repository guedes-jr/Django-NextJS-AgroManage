import {useEffect,useRef,useState} from 'react';
import {randomUUID} from 'expo-crypto';
import {Alert,KeyboardAvoidingView,Platform,ScrollView,Text,TextInput,View} from 'react-native';
import {useLocalSearchParams,usePreventRemove,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {canCreateCattle,canReadCattle} from '../cattle/contracts';
import {AgendaButton,Busy,FormField,styles as ui} from '../agenda/ui';
import {AgendaFormShell} from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {ActionGroup,ActionRow,Notice} from '../../components/mobile';
import {draftId,readDraft} from '../drafts/contracts';
import {draftStore,useDraftScope} from '../drafts/useLocalDraft';
import {notifyDrafts} from '../drafts/store';
import {milkCalendarDate} from './contracts';
import {milkMessages} from './messages';
import {worksheetCommandSchema,worksheetDecimal,worksheetRoute,worksheetSessions,
 type Worksheet,type WorksheetCommand,type WorksheetRoute,type WorksheetValues} from './dairyWorksheetContracts';
import {MilkStepper,MilkTotal} from './MilkStepper';
import {readLastCowMilk,saveLastCowMilk} from './lastMilkEntry';
import {MilkConcentrateField,completeFeeds,feedShortages,milkConcentrateMessages} from './MilkConcentrateField';

// Milk plus an optional concentrate given during milking; group feeding stays on its own screen.
const pt={title:'Lançar produção de leite',oxytocin:'Ocitocina',total:'Total',receipt:'Consultar recibo',resend:'Repetir o mesmo envio',saved:'Lançamento confirmado',online:'Este lançamento precisa de conexão.',lastEntry:'Preenchido com o último lançamento. Confira os valores antes de salvar.',tankUnavailable:'A fazenda precisa ter um único tanque ativo para receber o leite. Confira em Tanques.',remove:'Excluir lançamento',removeConfirm:'Excluir o lançamento desta vaca neste dia?',removed:'Lançamento excluído'};
export const dairyWorksheetCopy={
 'pt-BR':pt,'pt-PT':{...pt,title:'Registar produção de leite',saved:'Registo confirmado',online:'Este registo precisa de ligação.',lastEntry:'Preenchido com o último registo. Confira os valores antes de guardar.',remove:'Eliminar registo',removeConfirm:'Eliminar o registo desta vaca neste dia?',removed:'Registo eliminado'},
 en:{title:'Record milk production',oxytocin:'Oxytocin',total:'Total',receipt:'Check receipt',resend:'Retry the same submission',saved:'Entry confirmed',online:'This entry requires a connection.',lastEntry:'Filled in with the last entry. Check the values before saving.',tankUnavailable:'The farm must have exactly one active tank to receive milk. Check the Tanks screen.',remove:'Delete entry',removeConfirm:'Delete this cow\'s entry for this day?',removed:'Entry deleted'},
 es:{title:'Registrar producción de leche',oxytocin:'Oxitocina',total:'Total',receipt:'Consultar recibo',resend:'Repetir el mismo envío',saved:'Registro confirmado',online:'Este registro requiere conexión.',lastEntry:'Completado con el último registro. Revise los valores antes de guardar.',tankUnavailable:'La finca debe tener un solo tanque activo para recibir leche. Revise la pantalla de tanques.',remove:'Eliminar registro',removeConfirm:'¿Eliminar el registro de esta vaca en este día?',removed:'Registro eliminado'},
};
const feature='milk-worksheet' as const;

export function DairyWorksheetScreen(){
 const params=useLocalSearchParams(),parsed=worksheetRoute.safeParse(params);
 const {state,controller,language}=useAuth(),scope=useDraftScope(),router=useRouter();
 const t=dairyWorksheetCopy[language],w=workspaceMessages[language];
 const route=parsed.success?parsed.data:null;
 const context=route?`${route.farm}:${route.date}:${route.animal}`:'';
 const id=scope&&route?draftId(scope,feature,context):null;
 const allowed=!!id&&state.status==='signedIn'&&canReadCattle(state.session.user);
 const sheet=useQuery({
  queryKey:['dairy-worksheet',scope,context],enabled:allowed&&!(state.status==='signedIn'&&state.offline),
  queryFn:({signal})=>controller.dairyWorksheet(route!,signal),
 });
 const stored=useQuery({
  queryKey:['dairy-worksheet-pending',id],enabled:allowed,networkMode:'always',gcTime:0,staleTime:Infinity,
  queryFn:async()=>{
   const found=await draftStore.get(id!);
   if(!found)return null;
   const result=readDraft(found,worksheetCommandSchema);
   if(!result.ok||result.value.farm!==route!.farm||result.value.date!==route!.date||result.value.rows[0].animal!==route!.animal)throw Error('worksheet draft scope');
   return result.value;
  },
 });
 const back=()=>router.canGoBack()?router.back():router.replace('/milk');
 if(allowed&&id&&scope&&route&&stored.isSuccess&&(stored.data||sheet.data)){
  return <WorksheetEditor key={id} id={id} scope={scope} context={context} route={route} sheet={sheet.data} recovered={stored.data} onBack={back}/>;
 }
 const offline=state.status==='signedIn'&&state.offline;
 return <AgendaFormShell title={t.title} backLabel={w.back} onBack={back}><View style={ui.content}>
  {!allowed?<Notice tone="danger" text={w.noAccess}/>:offline&&stored.isSuccess?<Notice text={t.online}/>:stored.isError||sheet.isError?
   <><Notice tone="danger" text={w.error}/><AgendaButton label={w.retry} onPress={()=>{void stored.refetch();void sheet.refetch();}}/></>:<Busy label={w.loading}/>}
 </View></AgendaFormShell>;
}

function WorksheetEditor({id,scope,context,route,sheet,recovered,onBack}:{
 id:string;scope:string;context:string;route:WorksheetRoute;sheet?:Worksheet;recovered:WorksheetCommand|null;onBack:()=>void;
}){
 const {state,controller,language}=useAuth(),client=useQueryClient();
 const t=dairyWorksheetCopy[language],m=milkMessages[language],w=workspaceMessages[language];
 const row=sheet?.results[0],initial=recovered?.rows[0]??row;
 // One tank per farm: the milk always goes into the farm's tank.
 const tank=sheet?.tanks[0];
 const [expectedVersion]=useState(initial?.expected_version);
 const [values,setValues]=useState<WorksheetValues>(()=>(initial??{
  morning:'0',afternoon:'0',evening:'0',discarded_liters:'0',oxytocin_ml:'0',discard_reason:'',notes:'',feeds:[],
 }));
 const [prefilled,setPrefilled]=useState(false);
 const [preview,setPreview]=useState<WorksheetCommand>();
 const [pending,setPending]=useState(recovered);
 const [busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState('');
 const [dirty,setDirty]=useState(false),[leaving,setLeaving]=useState(false);
 const lock=useRef(false);
 const online=state.status==='signedIn'&&!state.offline;
 const canWrite=state.status==='signedIn'&&canCreateCattle(state.session.user);
 const canRemoveAny=state.status==='signedIn'&&['admin','manager'].includes(state.session.user.access.role);
 const [removed,setRemoved]=useState(false);
 const disabled=busy||!!pending||saved||!online||!canWrite;
 // A cow without an entry today starts from the last entry saved on this device for the farm.
 const fresh=!!row&&!row.recorded&&!recovered;
 useEffect(()=>{
  if(!fresh)return;
  let active=true;
  void readLastCowMilk(route.farm).then(last=>{if(active&&last){setValues(current=>({...current,...last}));setDirty(true);setPrefilled(true);}});
  return()=>{active=false;};
 },[fresh,route.farm]);
 usePreventRemove(busy||(dirty&&!pending&&!saved&&!leaving),({repeat})=>{
  if(lock.current)return;
  const leave=()=>{setLeaving(true);repeat();};
  if(Platform.OS==='web'){
   if(window.confirm(`${m.discardTitle}\n${m.discardBody}`))leave();
  }else Alert.alert(m.discardTitle,m.discardBody,[{text:m.stay,style:'cancel'},{text:m.discard,style:'destructive',onPress:leave}]);
 });
 const number=(value:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(value);
 const label=row?`${row.identifier}${row.name?` · ${row.name}`:''} · ${row.farm_name}`:t.title;
 const clearStored=async()=>{
  await draftStore.remove(id);
  notifyDrafts();
  client.setQueryData(['dairy-worksheet-pending',id],null);
 };
 async function send(command:WorksheetCommand,mode:'new'|'retry'|'receipt'){
  if(lock.current||!online||(mode!=='receipt'&&!canWrite))return;
  lock.current=true;setBusy(true);setError('');
  let prepared=mode!=='new';
  try{
   if(mode==='new'){
    const now=Date.now();
    await draftStore.save({id,scope,feature,context,formVersion:1,state:'unconfirmed',title:label.slice(0,160),
     route:{pathname:'/milk/worksheet',params:route,farm:null},payload:JSON.stringify(command),createdAt:now,updatedAt:now});
    prepared=true;
    setPending(command);
    client.setQueryData(['dairy-worksheet-pending',id],command);
    notifyDrafts();
   }
   if(mode==='receipt')await controller.reconcileDairyWorksheet(command);
   else await controller.saveDairyWorksheet(command);
   await clearStored();
   const sent=command.rows[0];
   setRemoved(sent.remove);
   if(!sent.remove)void saveLastCowMilk(command.farm,{morning:sent.morning,afternoon:sent.afternoon,evening:sent.evening,oxytocin_ml:sent.oxytocin_ml,discarded_liters:sent.discarded_liters,discard_reason:sent.discard_reason});
   setSaved(true);
   setPending(null);
   for(const key of ['dairy-worksheet','milk-list','milk-summary','dairy-overview','cattle-history','milk-tanks','milk-tank','milk-tank-movements','inventory','dairy-operations-stock'])void client.invalidateQueries({queryKey:[key]});
  }catch(reason){
   const status=isAxiosError(reason)?reason.response?.status:undefined;
   if(mode==='new'&&prepared&&status&&[400,403,404,409,422].includes(status)){
    try{await clearStored();setPending(null);setPreview(undefined);
     const details=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(details):value&&typeof value==='object'?Object.values(value).flatMap(details):[];
     setError(details(isAxiosError(reason)?reason.response?.data?.error?.detail??reason.response?.data:undefined).join(' ').slice(0,1000)||m.failed);}
    catch{setError(m.uncertain);}
   }else setError(prepared?m.uncertain:w.error);
  }finally{lock.current=false;setBusy(false);}
 }
 function submit(){
  if(!row||!tank||!expectedVersion||disabled)return;
  // Stock the server would refuse (expired, inactive or received later) is reported before the review.
  if(feedShortages(values.feeds,row.feeds,sheet?.products??[]).length){setError(milkConcentrateMessages[language].blocked);return;}
  const submission=worksheetCommandSchema.safeParse({
   mode:'individual',farm:route.farm,date:route.date,tank:tank.id,request_key:randomUUID(),
   rows:[{...values,animal:row.id,expected_version:expectedVersion,remove:false,
    ...Object.fromEntries([...worksheetSessions,'discarded_liters','oxytocin_ml'].map(field=>[field,worksheetDecimal(values[field as keyof Omit<WorksheetValues,'feeds'>])])),
    // Optional concentrate goes with the milk; silage and mineral already recorded go back unchanged.
    feeds:completeFeeds(values.feeds),
   }],
  });
  if(!submission.success){setError(m.invalid);return;}
  setError('');
  setPreview(submission.data);
 }
 function remove(){
  if(!row?.recorded||(!canRemoveAny&&!row.can_remove)||disabled)return;
  const command=worksheetCommandSchema.safeParse({
   mode:'individual',farm:route.farm,date:route.date,tank:tank?.id??null,request_key:randomUUID(),
   rows:[{morning:row.morning,afternoon:row.afternoon,evening:row.evening,discarded_liters:row.discarded_liters,oxytocin_ml:row.oxytocin_ml,
    discard_reason:row.discard_reason,notes:row.notes,feeds:row.feeds,animal:row.id,expected_version:row.expected_version,remove:true}],
  });
  if(!command.success){setError(w.error);return;}
  const confirmed=()=>void send(command.data,'new');
  if(Platform.OS==='web'){if(window.confirm(t.removeConfirm))confirmed();}
  else Alert.alert(t.remove,t.removeConfirm,[{text:m.stay,style:'cancel'},{text:t.remove,style:'destructive',onPress:confirmed}]);
 }
 const liters=worksheetSessions.reduce((sum,key)=>sum+Number(worksheetDecimal(values[key])),0);
 const change=(key:keyof Omit<WorksheetValues,'feeds'>,value:string)=>{setDirty(true);setPrefilled(false);setValues(current=>({...current,[key]:value}));};
 const input=(key:keyof Omit<WorksheetValues,'feeds'>,title:string,unit?:string)=>{
  const multiline=key==='notes';
  return <FormField key={key} label={title} unit={unit}><TextInput value={values[key]} accessibilityLabel={title} editable={!disabled}
   keyboardType={unit?'decimal-pad':'default'} multiline={multiline} maxLength={multiline?2000:key==='discard_reason'?200:12}
   onChangeText={value=>{setDirty(true);setValues(current=>({...current,[key]:value}));}} style={ui.fieldControl}/></FormField>;
 };
 const review=(command:WorksheetCommand)=><View style={ui.card}>
  {worksheetSessions.map(session=><Text key={session} style={ui.body}>{m[session]} · {number(Number(command.rows[0][session]))} L</Text>)}
  <Text style={ui.title}>{m.produced} · {number(liters)} L</Text>
  <Text style={ui.body}>{m.discarded} · {number(Number(command.rows[0].discarded_liters))} L{command.rows[0].discard_reason?` · ${command.rows[0].discard_reason}`:''}</Text>
  <Text style={ui.body}>{t.oxytocin} · {number(Number(command.rows[0].oxytocin_ml))} mL</Text>
  {command.rows[0].feeds.filter(feed=>feed.slot==='concentrate').map(feed=><Text key={feed.slot} style={ui.body}>{milkConcentrateMessages[language].title} · {sheet?.products.find(product=>product.id===feed.item)?.name??''} · {number(Number(feed.quantity_kg))} kg</Text>)}
  {!!command.rows[0].notes&&<Text style={ui.muted}>{command.rows[0].notes}</Text>}
 </View>;
 return <AgendaFormShell title={t.title} backLabel={w.back} onBack={onBack}>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
    <View style={ui.card}><Text style={ui.title}>{label}</Text><Text style={ui.muted}>{milkCalendarDate(route.date,language)}</Text></View>
    {saved?<Notice tone="success" text={removed?t.removed:t.saved}/>:pending?<>
     <Notice tone="warning" text={m.uncertain}/>
     {review(pending)}
     <AgendaButton label={t.receipt} disabled={!online||busy} onPress={()=>void send(pending,'receipt')}/>
     {canWrite&&<AgendaButton label={t.resend} disabled={!online||busy} onPress={()=>void send(pending,'retry')}/>}
    </>:preview?<>
     <Text accessibilityRole="header" style={ui.title}>{m.review}</Text>
     {review(preview)}
     <AgendaButton label={m.edit} disabled={busy} onPress={()=>setPreview(undefined)}/>
     <AgendaButton label={m.save} disabled={disabled} busy={busy} variant="primary" onPress={()=>void send(preview,'new')}/>
    </>:!row||sheet?.aggregate_mode?<Notice tone="warning" text={sheet?.aggregate_mode?m.aggregate:m.blocked}/>:<>
     {prefilled&&<Notice tone="success" text={t.lastEntry}/>}
     <View style={grid}>
      {worksheetSessions.map(session=><MilkStepper key={session} label={m[session]} unit="L" step={0.5} value={values[session]} disabled={disabled} onChange={value=>change(session,value)}/>)}
      <MilkTotal label={`${t.total} (L)`} value={Number.isFinite(liters)?number(liters):'—'}/>
      <MilkStepper label={t.oxytocin} unit="mL" step={1} value={values.oxytocin_ml} disabled={disabled} onChange={value=>change('oxytocin_ml',value)}/>
      <MilkStepper label={m.discarded} unit="L" step={0.5} value={values.discarded_liters} disabled={disabled} onChange={value=>change('discarded_liters',value)}/>
     </View>
     {Number(worksheetDecimal(values.discarded_liters))>0&&input('discard_reason',m.reason)}
     {input('notes',m.notes)}
     <MilkConcentrateField feeds={values.feeds} saved={row.feeds} products={sheet?.products??[]} disabled={disabled} language={language} onChange={feeds=>{setDirty(true);setValues(current=>({...current,feeds}));}}/>
     {!tank&&<Notice tone="warning" text={t.tankUnavailable}/>}
     <AgendaButton label={m.review} variant="primary" disabled={disabled||!tank} onPress={submit}/>
     {(canRemoveAny||row.can_remove)&&row.recorded&&<ActionGroup><ActionRow tone="danger" label={t.remove} disabled={disabled} onPress={remove}/></ActionGroup>}
    </>}
    {!online&&<Notice text={t.online}/>}
    {!canWrite&&!saved&&!pending&&<Notice text={m.readonly}/>}
    {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
   </ScrollView>
  </KeyboardAvoidingView>
 </AgendaFormShell>;
}
const grid={flexDirection:'row',flexWrap:'wrap',gap:12} as const;
