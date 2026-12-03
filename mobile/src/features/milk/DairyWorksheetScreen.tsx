import {useRef,useState} from 'react';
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
import {BottomSheet,ListRow,Notice} from '../../components/mobile';
import {draftId,readDraft} from '../drafts/contracts';
import {draftStore,useDraftScope} from '../drafts/useLocalDraft';
import {notifyDrafts} from '../drafts/store';
import {milkCalendarDate} from './contracts';
import {milkMessages} from './messages';
import {worksheetCommandSchema,worksheetDecimal,worksheetRoute,worksheetSessions,worksheetSlots,
 type Worksheet,type WorksheetCommand,type WorksheetRoute,type WorksheetSlot,type WorksheetValues} from './dairyWorksheetContracts';

const pt={title:'Lançar leite e alimentação',feed:'Alimentação',concentrate:'Ração concentrada',silage:'Silagem',mineral:'Mineral',oxytocin:'Ocitocina',product:'Selecionar produto',quantity:'Quantidade',receipt:'Consultar recibo',resend:'Repetir o mesmo envio',saved:'Lançamento confirmado',online:'Este lançamento precisa de conexão.',remove:'Remover produto'};
export const dairyWorksheetCopy={
 'pt-BR':pt,'pt-PT':{...pt,title:'Registar leite e alimentação',concentrate:'Ração concentrada',product:'Selecionar produto'},
 en:{title:'Record milk and feeding',feed:'Feeding',concentrate:'Concentrate',silage:'Silage',mineral:'Mineral',oxytocin:'Oxytocin',product:'Select product',quantity:'Quantity',receipt:'Check receipt',resend:'Retry the same submission',saved:'Entry confirmed',online:'This entry requires a connection.',remove:'Remove product'},
 es:{title:'Registrar leche y alimentación',feed:'Alimentación',concentrate:'Concentrado',silage:'Ensilado',mineral:'Mineral',oxytocin:'Oxitocina',product:'Seleccionar producto',quantity:'Cantidad',receipt:'Consultar recibo',resend:'Repetir el mismo envío',saved:'Registro confirmado',online:'Este registro requiere conexión.',remove:'Quitar producto'},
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

type FeedDraft=Record<WorksheetSlot,{item:string;quantity_kg:string}>;

function WorksheetEditor({id,scope,context,route,sheet,recovered,onBack}:{
 id:string;scope:string;context:string;route:WorksheetRoute;sheet?:Worksheet;recovered:WorksheetCommand|null;onBack:()=>void;
}){
 const {state,controller,language}=useAuth(),client=useQueryClient();
 const t=dairyWorksheetCopy[language],m=milkMessages[language],w=workspaceMessages[language];
 const row=sheet?.results[0],initial=recovered?.rows[0]??row;
 const [expectedVersion]=useState(initial?.expected_version);
 const [values,setValues]=useState(()=>(initial??{
  morning:'0',afternoon:'0',evening:'0',discarded_liters:'0',oxytocin_ml:'0',discard_reason:'',notes:'',feeds:[],
 }));
 const [feeds,setFeeds]=useState(()=>Object.fromEntries(worksheetSlots.map(slot=>[
  slot,initial?.feeds.find(item=>item.slot===slot)??{item:'',quantity_kg:''},
 ])) as FeedDraft);
 const [picker,setPicker]=useState<WorksheetSlot>();
 const [preview,setPreview]=useState<WorksheetCommand>();
 const [pending,setPending]=useState(recovered);
 const [busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState('');
 const [dirty,setDirty]=useState(false),[leaving,setLeaving]=useState(false);
 const lock=useRef(false);
 const online=state.status==='signedIn'&&!state.offline;
 const canWrite=state.status==='signedIn'&&canCreateCattle(state.session.user);
 const disabled=busy||!!pending||saved||!online||!canWrite;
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
   setSaved(true);
   setPending(null);
   for(const key of ['milk-list','milk-summary','dairy-overview','cattle-history','milk-tanks','inventory','dairy-operations-stock'])void client.invalidateQueries({queryKey:[key]});
  }catch(reason){
   const status=isAxiosError(reason)?reason.response?.status:undefined;
   if(mode==='new'&&prepared&&status&&[400,403,404,409,422].includes(status)){
    try{await clearStored();setPending(null);setPreview(undefined);setError(m.failed);}
    catch{setError(m.uncertain);}
   }else setError(prepared?m.uncertain:w.error);
  }finally{lock.current=false;setBusy(false);}
 }
 function submit(){
  if(!row||!expectedVersion||disabled)return;
  const submission=worksheetCommandSchema.safeParse({
   mode:'individual',farm:route.farm,date:route.date,tank:null,request_key:randomUUID(),
   rows:[{...values,animal:row.id,expected_version:expectedVersion,remove:false,
    ...Object.fromEntries([...worksheetSessions,'discarded_liters','oxytocin_ml'].map(field=>[field,worksheetDecimal(values[field as keyof Omit<WorksheetValues,'feeds'>])])),
    feeds:worksheetSlots.filter(slot=>feeds[slot].item||Number(worksheetDecimal(feeds[slot].quantity_kg))!==0).map(slot=>({slot,item:feeds[slot].item,quantity_kg:worksheetDecimal(feeds[slot].quantity_kg)})),
   }],
  });
  if(!submission.success){setError(m.invalid);return;}
  setError('');
  setPreview(submission.data);
 }
 const liters=worksheetSessions.reduce((sum,key)=>sum+Number(worksheetDecimal(values[key])),0);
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
  {command.rows[0].feeds.map(feed=><Text key={feed.slot} style={ui.body}>{t[feed.slot]} · {sheet?.products.find(product=>product.id===feed.item)?.name??'—'} · {number(Number(feed.quantity_kg))} kg</Text>)}
  {!!command.rows[0].notes&&<Text style={ui.muted}>{command.rows[0].notes}</Text>}
 </View>;
 return <AgendaFormShell title={t.title} backLabel={w.back} onBack={onBack}>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
    <View style={ui.card}><Text style={ui.title}>{label}</Text><Text style={ui.muted}>{milkCalendarDate(route.date,language)}</Text></View>
    {saved?<Notice tone="success" text={t.saved}/>:pending?<>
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
     {worksheetSessions.map(session=>input(session,m[session],'L'))}
     <Text style={ui.title}>{m.produced} · {Number.isFinite(liters)?number(liters):'—'} L</Text>
     {input('discarded_liters',m.discarded,'L')}
     {Number(worksheetDecimal(values.discarded_liters))>0&&input('discard_reason',m.reason)}
     {input('oxytocin_ml',t.oxytocin,'mL')}
     {input('notes',m.notes)}
     <Text accessibilityRole="header" style={ui.title}>{t.feed}</Text>
     {worksheetSlots.map(slot=>{
      const selected=sheet?.products.find(product=>product.id===feeds[slot].item);
      return <View key={slot} style={ui.card}>
       <Text style={ui.label}>{t[slot]}</Text>
       <AgendaButton label={selected?.name??t.product} disabled={disabled} onPress={()=>setPicker(slot)}/>
       {(selected||feeds[slot].item)&&<>
        <FormField label={t.quantity} unit="kg"><TextInput accessibilityLabel={`${t[slot]} · ${t.quantity}`} value={feeds[slot].quantity_kg} editable={!disabled} keyboardType="decimal-pad"
         onChangeText={quantity_kg=>{setDirty(true);setFeeds(current=>({...current,[slot]:{...current[slot],quantity_kg}}));}} style={ui.fieldControl}/></FormField>
        <AgendaButton label={t.remove} disabled={disabled} onPress={()=>{setDirty(true);setFeeds(current=>({...current,[slot]:{item:'',quantity_kg:''}}));}}/>
       </>}
      </View>;
     })}
     <AgendaButton label={m.review} variant="primary" disabled={disabled} onPress={submit}/>
    </>}
    {!online&&<Notice text={t.online}/>}
    {!canWrite&&!saved&&!pending&&<Notice text={m.readonly}/>}
    {!!error&&<Text style={ui.error} accessibilityRole="alert">{error}</Text>}
   </ScrollView>
   <BottomSheet visible={!!picker} title={t.product} language={language} onClose={()=>setPicker(undefined)}>
    {sheet?.products.map(product=><ListRow key={product.id} title={product.name} value={`${number(Number(product.stock_kg))} kg`} onPress={()=>{
     if(picker){setDirty(true);setFeeds(current=>({...current,[picker]:{item:product.id,quantity_kg:current[picker].quantity_kg}}));}
     setPicker(undefined);
    }}/>)}
    {!sheet?.products.length&&<Text style={ui.muted}>{m.empty}</Text>}
   </BottomSheet>
  </KeyboardAvoidingView>
 </AgendaFormShell>;
}
