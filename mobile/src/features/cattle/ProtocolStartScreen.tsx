import {useId,useRef,useState} from 'react';
import {Alert,FlatList,KeyboardAvoidingView,Platform,Text,TextInput,View} from 'react-native';
import {useLocalSearchParams,usePreventRemove,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {randomUUID} from 'expo-crypto';
import {isAxiosError} from 'axios';
import {z} from 'zod';
import {useAuth} from '../auth/AuthProvider';
import {SearchPicker} from '../../components/mobile/SearchPicker';
import {EmptyState,ErrorState,ListRow,SkeletonList,mobileUiMessages} from '../../components/mobile';
import {useInfinitePages} from '../../components/mobile/useInfinitePages';
import { AgendaButton, Busy, styles as s } from '../agenda/ui';
import { AgendaFormShell as AgendaShell } from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {ProtocolStartChanged,ProtocolStartUnconfirmed} from '../../services/authApi';
import {productionSchema} from './contracts';
import {protocolMessages} from './protocolMessages';
import {protocolStartMessages} from './protocolStartMessages';
import {canStartProtocol,protocolStartInputSchema,type ProtocolStartOptions,type ProtocolStartAnimal,type ProtocolStartReview,type ProtocolCycleStatus} from './protocolStartContracts';
import type {Protocol} from './protocolContracts';
import type {OccurrenceMember} from './occurrenceContracts';
export function ProtocolStartScreen(){
 const params=useLocalSearchParams(),route=z.object({production:productionSchema,farm:z.uuid()}).safeParse(params),instance=useId(),{state,controller,language}=useAuth(),router=useRouter(),t=protocolStartMessages[language],w=workspaceMessages[language],allowed=route.success&&state.status==='signedIn'&&canStartProtocol(state.session.user);
 const q=useQuery({queryKey:['protocol-start-options',instance,params.production,params.farm],enabled:allowed,staleTime:0,gcTime:0,refetchOnWindowFocus:false,refetchOnReconnect:false,queryFn:({signal})=>{if(!route.success)throw Error('route');return controller.protocolStartOptions(route.data.farm,route.data.production,signal);}}),back=()=>router.canGoBack()?router.back():router.replace('/');
 if(!allowed||q.isError)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.error}>{allowed?t.failed:w.noAccess}</Text>{allowed&&<AgendaButton label={w.retry} onPress={()=>void q.refetch()}/>}</View></AgendaShell>;
 if(q.isPending)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><Busy label={w.loading}/></AgendaShell>;
 return <Editor options={q.data} guided={q.data.production==='dairy'&&params.fromReproduction==='1'}/>;
}
function Editor({options,guided}:{options:ProtocolStartOptions;guided:boolean}){
 const {controller,language}=useAuth(),router=useRouter(),client=useQueryClient(),t=protocolStartMessages[language],p=protocolMessages[language],w=workspaceMessages[language];
 const [animal,setAnimal]=useState<ProtocolStartAnimal>(),[protocol,setProtocol]=useState<Protocol>(),[member,setMember]=useState(options.actor),[date,setDate]=useState(options.today),[requestKey]=useState(randomUUID),[picker,setPicker]=useState<'animals'|'protocols'|'members'|null>(null),[review,setReview]=useState<ProtocolStartReview|null>(null),[saved,setSaved]=useState<string|null>(null),[busy,setBusy]=useState(false),[unknown,setUnknown]=useState(false),[blocked,setBlocked]=useState(false),[leaving,setLeaving]=useState(false),[message,setMessage]=useState('');const lock=useRef(false),disabled=busy||!!saved||unknown||blocked;
 const [cycleStatus,setCycleStatus]=useState<ProtocolCycleStatus>();
 const cycleLabels={cycling:t.cycling,not_cycling:t.notCycling};
 const command=()=>protocolStartInputSchema.parse({farm:options.farm.id,production:options.production,animal:animal?.id,animal_version:animal?.version,protocol:protocol?.id,protocol_version:protocol?.version,start_date:date,assigned_to:member.id,request_key:requestKey,...(cycleStatus?{cycle_status:cycleStatus}:{})});
 usePreventRemove(!saved&&!leaving&&(!!cycleStatus||!!animal||!!protocol||date!==options.today||member.id!==options.actor.id||busy||unknown||blocked),({repeat})=>{if(lock.current)return;const leave=()=>{setLeaving(true);repeat();};if(Platform.OS==='web'){if(window.confirm(`${t.discard}\n${t.discardBody}`))leave();}else Alert.alert(t.discard,t.discardBody,[{text:t.stay,style:'cancel'},{text:t.leave,style:'destructive',onPress:leave}]);});
 const fail=(error:unknown,commit:boolean)=>{if(error instanceof ProtocolStartUnconfirmed){setUnknown(true);setMessage(t.unknown);}else if(error instanceof ProtocolStartChanged||isAxiosError(error)&&error.response?.status===409){setBlocked(true);setMessage(t.changed);}else if(error instanceof z.ZodError)setMessage(t.invalid);else {const flat=(v:unknown):string[]=>typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(flat):v&&typeof v==='object'?Object.values(v).flatMap(flat):[];setMessage(isAxiosError(error)?flat(error.response?.data?.error?.detail??error.response?.data).join(' ').slice(0,1000)||t.failed:t.failed);if(commit)setBlocked(true);}};
 const prepare=async()=>{if(lock.current||disabled)return;setMessage('');try{const value=command();if(animal?.entry_date&&date<animal.entry_date){setMessage(t.invalid);return;}lock.current=true;setBusy(true);setReview(await controller.previewProtocolStart(value));}catch(error){fail(error,false);}finally{lock.current=false;setBusy(false);}};
 const confirm=async()=>{if(lock.current||disabled||!review)return;lock.current=true;setBusy(true);setMessage('');try{const result=await controller.confirmProtocolStart(command(),review);setSaved(result.id);for(const key of ['cattle-protocols','cattle-protocol','agenda','home','workspace-priorities'])void client.invalidateQueries({queryKey:[key]});}catch(error){setReview(null);fail(error,true);}finally{lock.current=false;setBusy(false);}};
 const history=()=>router.push({pathname:'/cattle/[production]/protocols',params:{production:options.production,farm:options.farm.id,search:animal?.identifier.slice(0,100)??'',reconcile:'1'}});
 const format=(value:string)=>new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
 if(guided&&!cycleStatus)return <AgendaShell title={t.title} backLabel={w.back} onBack={()=>router.canGoBack()?router.back():router.replace('/')}>
   <View style={s.content}><View style={s.card}>
     <Text accessibilityRole="header" style={s.heading}>{t.cycleQuestion}</Text>
     <View style={s.row}>{(['cycling','not_cycling'] as const).map(value=>
       <AgendaButton key={value} label={cycleLabels[value]} onPress={()=>setCycleStatus(value)}/>)}</View>
   </View></View>
 </AgendaShell>;
 return <AgendaShell title={t.title} backLabel={w.back} onBack={()=>{if(!lock.current){if(router.canGoBack())router.back();else router.replace('/');}}}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><FlatList contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" data={saved?[]:review?.steps??[]} keyExtractor={step=>String(step.number)} ListHeaderComponent={<View style={{gap:12}}><Text style={s.heading}>{options.farm.name}</Text>{saved?<><Text accessibilityRole="alert" style={s.title}>{t.saved}</Text><AgendaButton label={t.detail} onPress={()=>router.replace({pathname:'/cattle/[production]/protocol-detail',params:{production:options.production,farm:options.farm.id,kind:'protocol-runs',id:saved}})}/></>:review?<View style={s.card}><Text style={s.heading}>{review.animal.identifier} · {review.protocol.name}</Text><Text style={s.body}>{p.version} {review.protocol.version}</Text>{review.cycle_status&&<Text style={s.body}>{cycleLabels[review.cycle_status]}</Text>}<Text style={s.body}>{p.start}: {format(review.start_date)}</Text><Text style={s.body}>{p.assigned}: {review.assigned_to.full_name}</Text><Text style={s.muted}>{t.scope}</Text></View>:<><Text style={s.muted}>{t.scope}</Text>{cycleStatus&&<Text style={s.label}>{cycleLabels[cycleStatus]}</Text>}<AgendaButton label={t.animal} disabled={disabled} onPress={()=>setPicker('animals')}/>{animal&&<Text style={s.heading}>{animal.identifier}</Text>}{guided?<ProtocolMarkers options={options} selected={protocol?.id} disabled={disabled} onSelect={setProtocol}/>
   :<><AgendaButton label={t.protocol} disabled={disabled} onPress={()=>setPicker('protocols')}/>{protocol&&<Text style={s.heading}>{protocol.name} · {p.version} {protocol.version}</Text>}</>}<Text style={s.label}>{t.date}</Text><TextInput style={s.input} accessibilityLabel={t.date} value={date} onChangeText={setDate} editable={!disabled} maxLength={10}/><View style={s.card}><Text style={s.heading}>{member.full_name}</Text><AgendaButton label={t.member} disabled={disabled} onPress={()=>setPicker('members')}/></View></>}</View>} renderItem={({item})=><View style={s.card}><Text style={s.heading}>{item.number+1}. {item.name}</Text><Text style={s.body}>{p.relative}: {item.day} · {p.due}: {format(item.due_date)}</Text></View>} ListFooterComponent={!review&&!saved?<View style={{gap:12}}>{!!message&&<Text accessibilityRole="alert" style={s.error}>{message}</Text>}<AgendaButton variant="primary" busy={busy} label={busy?w.loading:t.review} disabled={disabled} onPress={()=>void prepare()}/>{(unknown||blocked)&&<AgendaButton label={t.history} onPress={history}/>}</View>:undefined}/>{review&&!saved&&<View style={[s.content,{paddingTop:10,paddingBottom:12,gap:8,borderTopWidth:1,borderColor:'#DCE5D6'}]}>{!!message&&<Text accessibilityRole="alert" style={s.error}>{message}</Text>}<AgendaButton variant="primary" busy={busy} label={busy?w.loading:t.confirm} disabled={disabled} onPress={()=>void confirm()}/><AgendaButton label={t.edit} disabled={disabled} onPress={()=>setReview(null)}/></View>}</KeyboardAvoidingView>{picker&&<Picker options={options} mode={picker} onClose={()=>setPicker(null)} onSelect={value=>{if(value.animal)setAnimal(value.animal);if(value.protocol)setProtocol(value.protocol);if(value.member)setMember(value.member);setPicker(null);}}/>}</AgendaShell>;
}
function ProtocolMarkers({options,selected,disabled,onSelect}:{options:ProtocolStartOptions;selected?:string;disabled:boolean;onSelect:(protocol:Protocol)=>void}){
 const {controller,language}=useAuth(),t=protocolStartMessages[language],p=protocolMessages[language],w=workspaceMessages[language];
 const list=useInfinitePages<Protocol>({
   queryKey:['cattle-protocols','start-markers',options.production,options.farm.id],
   enabled:true,
   fetchPage:async(page,signal)=>{
     const result=await controller.cattleProtocols({kind:'protocols',production:options.production,farm:options.farm.id,page,search:''},signal);
     return {...result,results:result.results.filter((row):row is Protocol=>'name' in row)};
   },
 });
 return <View style={{gap:8}}>
   <Text style={s.label} accessibilityRole="header">{t.protocol}</Text>
   {list.isPending?<SkeletonList rows={2}/>:list.isError?<ErrorState message={w.error} language={language} onRetry={()=>void list.refetch()}/>:
     !list.rows.length?<EmptyState title={t.emptyCatalog}/>:list.rows.map(protocol=>{
       const marked=selected===protocol.id;
       return <ListRow key={protocol.id} title={protocol.name} subtitle={`${p.version} ${protocol.version}`}
         leading={<Text aria-hidden style={s.badge}>{marked?'●':'○'}</Text>}
         selected={marked} disabled={disabled} onPress={()=>onSelect(protocol)}/>;
     })}
   {list.hasNextPage&&<AgendaButton label={mobileUiMessages[language].more}
     busy={list.isFetchingNextPage} disabled={disabled||list.isFetchingNextPage} onPress={list.loadMore}/>}
 </View>;
}
type Choice={id:string;label:string;detail:string;animal?:ProtocolStartAnimal;protocol?:Protocol;member?:OccurrenceMember};
function Picker({options,mode,onClose,onSelect}:{options:ProtocolStartOptions;mode:'animals'|'protocols'|'members';onClose:()=>void;onSelect:(value:Choice)=>void}){
 const {controller,language}=useAuth(),t=protocolStartMessages[language],p=protocolMessages[language],w=workspaceMessages[language];
 const fetchPage=async(page:number,search:string,signal:AbortSignal)=>{if(mode==='members'){const r=await controller.cattleOccurrenceMembers(options.farm.id,options.production,page,search,signal);return {...r,results:r.results.map((member):Choice=>({id:member.id,label:member.full_name,detail:'',member}))};}if(mode==='animals'){const r=await controller.protocolStartAnimals(options.farm.id,options.production,page,search,signal);return {...r,results:r.results.map((animal):Choice=>({id:animal.id,label:animal.identifier,detail:animal.entry_date??'',animal}))};}const r=await controller.cattleProtocols({kind:'protocols',farm:options.farm.id,production:options.production,page,search},signal);return {...r,results:r.results.filter((row):row is Protocol=>'name' in row).map((protocol):Choice=>({id:protocol.id,label:protocol.name,detail:`${p.version} ${protocol.version}`,protocol}))};};
 return <SearchPicker<Choice> title={t[mode==="animals"?"animal":mode==="members"?"member":"protocol"]} language={language} searchable={true} searchPlaceholder={t.search} emptyLabel={t.empty} emptyCatalogLabel={mode==='protocols'&&options.production==='dairy'?t.emptyCatalog:undefined} errorLabel={w.error} selectLabel={t.select} queryKey={['protocol-start-picker',options.farm.id,options.production,mode]} fetchPage={fetchPage} keyExtractor={item=>item.id} row={item=>({title:item.label,subtitle:item.detail||undefined})} onSelect={onSelect} onClose={onClose}/>;
}
