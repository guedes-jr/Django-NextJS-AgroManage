import {dairyReproductionMessages} from './dairyReproductionMessages';
import {useId,useRef,useState} from 'react';
import {Alert,FlatList,Keyboard,KeyboardAvoidingView,Modal,Platform,ScrollView,Text,TextInput,View} from 'react-native';
import {SearchPicker} from '../../components/mobile/SearchPicker';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useLocalSearchParams,usePreventRemove,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Controller,useForm,useWatch} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {isAxiosError} from 'axios';
import {z} from 'zod';
import {useAuth} from '../auth/AuthProvider';
import { AgendaButton, Busy, styles as s } from '../agenda/ui';
import { AgendaFormShell as AgendaShell } from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {MatingContextChanged,MatingSaveUnconfirmed} from '../../services/authApi';
import {canCreateCattle,productionSchema,type Production} from './contracts';
import {matingInputSchema,matingTypes,type MatingAnimal,type MatingOptions,type MatingReview} from './matingContracts';
import {matingMessages} from './matingMessages';
import {canReadInventory} from '../inventory/contracts';
export type SemenLot = {id:string;label:string;unit:string};
export function SemenPicker({date,onSelect,onClose}:{date:string;onSelect:(lot:SemenLot)=>void;onClose:()=>void}){
 const {controller,language}=useAuth(),w=workspaceMessages[language],t=dairyReproductionMessages[language];
 return <SearchPicker<SemenLot> title={t.stockSemen} language={language} searchPlaceholder={t.searchSemen}
   emptyLabel={t.noSemenLots} errorLabel={w.error} selectLabel={t.stockSemen} queryKey={['dairy-mating-semen',date]}
   fetchPage={(page,search,signal)=>controller.dairyMatingSemenLots(date,page,signal,search)}
   keyExtractor={lot=>lot.id} row={lot=>({title:lot.label})} onSelect={onSelect} onClose={onClose}/>;
}

function SirePicker({onSelect,onClose,production}:{onSelect:(sire:MatingAnimal)=>void;onClose:()=>void;production:Production}){
 const {controller,language}=useAuth(),t=matingMessages[language],w=workspaceMessages[language];const [page,setPage]=useState(1),[search,setSearch]=useState(''),[draft,setDraft]=useState('');
 const q=useQuery({queryKey:['mating-sires',production,page,search],staleTime:0,queryFn:({signal})=>controller.matingSires(page,search,signal,production)});
 return <Modal animationType="slide" onRequestClose={onClose}><SafeAreaView style={{flex:1,backgroundColor:'#F6F8F1'}}><FlatList<MatingAnimal> contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" data={q.isError?[]:q.data?.results??[]} keyExtractor={row=>row.id} ListHeaderComponent={<View style={{gap:12}}><Text style={s.heading}>{t.choose}</Text><AgendaButton label={w.back} onPress={onClose}/><TextInput style={s.input} accessibilityLabel={t.search} value={draft} maxLength={100} onChangeText={setDraft} onSubmitEditing={()=>{setSearch(draft.trim());setPage(1);}}/><AgendaButton label={t.find} onPress={()=>{setSearch(draft.trim());setPage(1);}}/>{q.isPending&&<Busy label={w.loading}/ >}{q.isError&&<><Text style={s.error}>{w.error}</Text><AgendaButton label={w.retry} onPress={()=>void q.refetch()}/></>}</View>} renderItem={({item})=><View style={s.card}><Text style={s.title}>{item.identifier}</Text><Text style={s.body}>{item.farm_name}</Text><AgendaButton label={`${t.pick}: ${item.identifier} · ${item.farm_name}`} onPress={()=>{Keyboard.dismiss();onSelect(item);}}/></View>} ListEmptyComponent={!q.isPending&&!q.isError?<Text style={s.body}>{t.empty}</Text>:undefined} ListFooterComponent={<View style={s.row}><AgendaButton label={w.previous} disabled={page===1||q.isFetching} onPress={()=>setPage(p=>p-1)}/><Text>{w.page} {page}</Text><AgendaButton label={w.next} disabled={!q.data?.next||q.isFetching} onPress={()=>setPage(p=>p+1)}/></View>}/></SafeAreaView></Modal>;
}
export function MatingScreen(){
 const params=useLocalSearchParams(),route=z.object({production:productionSchema,id:z.uuid(),farm:z.uuid()}).safeParse(params),instance=useId();const {state,controller,language}=useAuth(),router=useRouter(),t=matingMessages[language],w=workspaceMessages[language];const allowed=route.success&&state.status==='signedIn'&&canCreateCattle(state.session.user);
 const q=useQuery({queryKey:['cattle-mating',instance,params.production,params.id,params.farm],enabled:allowed,staleTime:0,gcTime:0,refetchOnWindowFocus:false,refetchOnReconnect:false,queryFn:({signal})=>{if(!route.success)throw Error('route');return controller.matingOptions(route.data.id,route.data.production,route.data.farm,signal);}});
 const back=()=>router.canGoBack()?router.back():router.replace('/');
 if(!allowed||q.isError)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.error}>{allowed?t.unavailable:w.noAccess}</Text>{allowed&&<AgendaButton label={w.retry} onPress={()=>void q.refetch()}/>}</View></AgendaShell>;
 if(q.isPending||!route.success)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><Busy label={w.loading}/></AgendaShell>;
 return <Editor options={q.data} production={route.data.production}/>;
}
const formSchema=z.object({mating_type:z.enum(['',...matingTypes]),mating_date:z.iso.date(),sire_info:z.string(),expected_diagnosis_date:z.string(),notes:z.string(),semen_dose_cost:z.string(),inseminator:z.string()});
type Form=z.infer<typeof formSchema>;
function Editor({options,production}:{options:MatingOptions;production:Production}){
 const {state,controller,language}=useAuth(),router=useRouter(),client=useQueryClient(),t=matingMessages[language],w=workspaceMessages[language];
 const dairy=production==='dairy';
 const dairyCopy=dairyReproductionMessages[language];
 const stockAllowed=dairy&&state.status==='signedIn'&&canReadInventory(state.session.user);
 const {control,setValue,getValues,handleSubmit,formState:{isDirty}}=useForm<Form>({resolver:zodResolver(formSchema),defaultValues:{mating_type:'',mating_date:options.today,sire_info:'',expected_diagnosis_date:'',notes:'',semen_dose_cost:'',inseminator:''}});
 const type=useWatch({control,name:'mating_type'});const [sire,setSire]=useState<MatingAnimal|null>(null),[picker,setPicker]=useState(false),[review,setReview]=useState<MatingReview|null>(null),[busy,setBusy]=useState(false),[unknown,setUnknown]=useState(false),[blocked,setBlocked]=useState(false),[saved,setSaved]=useState(false),[message,setMessage]=useState(''),[leaving,setLeaving]=useState(false);const lock=useRef(false);
 const matingDay=useWatch({control,name:'mating_date'});
 const [useStock,setUseStock]=useState(false);
 const [semenLot,setSemenLot]=useState<SemenLot|null>(null);
 const [semenQuantity,setSemenQuantity]=useState('1');
 const [semenPicker,setSemenPicker]=useState(false);
 const command=(v:Form)=>{
   const {semen_dose_cost,inseminator,...fields}=v;
   const artificial=v.mating_type!=='natural';
   const stock=artificial&&useStock?semenLot:null;
   return matingInputSchema.parse({...fields,expected_farm:options.animal.farm,animal_version:options.animal.version,
     expected_diagnosis_date:v.expected_diagnosis_date||null,sire:sire?.id??null,expected_sire_farm:sire?.farm??null,sire_version:sire?.version??null,
     ...(dairy&&v.mating_type==='ai'?{resolve_iatf:true}:{}),
     ...(stock?{semen_lot:stock.id,semen_quantity:semenQuantity.replace(',','.')} : {}),
     ...(dairy&&artificial&&!useStock&&semen_dose_cost?{semen_dose_cost:semen_dose_cost.replace(',','.')}:{}),
     ...(dairy&&artificial&&inseminator.trim()?{inseminator:inseminator.trim()}:{}),
   });
 };
 usePreventRemove(!saved&&!leaving&&(isDirty||busy||unknown||blocked),({repeat})=>{if(lock.current)return;const leave=()=>{setLeaving(true);repeat();};const body=unknown?t.unknownLeave:t.discardBody;if(Platform.OS==='web'){if(window.confirm(`${t.discard}\n${body}`))leave();}else Alert.alert(t.discard,body,[{text:t.keep,style:'cancel'},{text:t.leave,style:'destructive',onPress:leave}]);});
 const fail=(error:unknown,commit:boolean)=>{if(error instanceof MatingSaveUnconfirmed){setUnknown(true);setMessage(t.unknown);}else if(error instanceof MatingContextChanged||isAxiosError(error)&&error.response?.status===409){if(commit||error instanceof MatingContextChanged)setBlocked(true);setMessage(t.changed);}else if(error instanceof z.ZodError)setMessage(t.invalid);else if(isAxiosError(error)&&[400,403,404].includes(error.response?.status??0)){const flat=(v:unknown):string[]=>typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(flat):v&&typeof v==='object'?Object.values(v).flatMap(flat):[];setMessage(flat(error.response?.data?.error?.detail??error.response?.data).join(' ').slice(0,1000)||t.failed);}else setMessage(t.failed);};
 const prepare=async(v:Form)=>{if(lock.current||unknown||blocked||saved)return;setReview(null);setMessage('');if(useStock&&!semenLot){setMessage(t.invalid);return;}try{const value=command(v);if(value.mating_date>options.today||options.earliest_date&&value.mating_date<options.earliest_date){setMessage(t.invalid);return;}lock.current=true;setBusy(true);Keyboard.dismiss();setReview(await controller.previewMating(options.animal.id,production,value));}catch(error){fail(error,false);}finally{lock.current=false;setBusy(false);}};
 const confirm=async()=>{if(lock.current||!review||unknown||blocked||saved)return;lock.current=true;setBusy(true);setMessage('');try{await controller.confirmMating(options.animal.id,production,command(getValues()),review);setSaved(true);setReview(null);for(const key of ['dairy-mating-semen','dairy-reproduction-stock-alerts','cattle-reproduction','cattle-reproduction-detail','cattle','cattle-detail','cattle-history','cattle-overview','agenda','home'])void client.invalidateQueries({queryKey:[key]});}catch(error){setReview(null);fail(error,true);}finally{lock.current=false;setBusy(false);}};
 const input=(name:'mating_date'|'expected_diagnosis_date'|'notes'|'sire_info'|'semen_dose_cost'|'inseminator',label:string)=><View key={name} style={{gap:6}}>
   <Text style={s.label}>{label}</Text><Controller control={control} name={name} render={({field})=><TextInput ref={field.ref} accessibilityLabel={label}
     style={[s.input,name==='notes'&&{minHeight:90,textAlignVertical:'top'}]} value={field.value} onBlur={field.onBlur}
     onChangeText={value=>{field.onChange(value);if(dairy&&name==='mating_date')setSemenLot(null);}}
     editable={!disabled} multiline={name==='notes'} keyboardType={name==='semen_dose_cost'?'decimal-pad':'default'}
     maxLength={name==='notes'?2000:name.endsWith('_date')?10:name==='semen_dose_cost'?11:100}/>}/>
 </View>;
 const disabled=busy||unknown||blocked||saved;const date=(v:string)=>new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${v}T12:00:00Z`));
 return <AgendaShell title={t.title} backLabel={w.back} onBack={()=>{if(!lock.current){if(router.canGoBack())router.back();else router.replace('/');}}}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><View style={s.card}><Text style={s.heading}>{options.animal.identifier}</Text><Text style={s.body}>{options.animal.farm_name}</Text></View>{saved?<><Text accessibilityRole="alert" style={s.title}>{t.saved}</Text><AgendaButton label={t.detail} onPress={()=>router.dismissTo({pathname:'/cattle/[production]/reproduction-detail',params:{production,id:options.animal.id,farm:options.animal.farm}})}/></>:review?<><View style={s.card}><Text accessibilityRole="header" style={s.heading}>{t.reviewTitle}</Text><Text style={s.title}>{t[review.mating_type]}</Text><Text style={s.body}>{t.date}: {date(review.mating_date)}</Text><Text style={s.body}>{review.sire?`${t.sire}: ${review.sire.identifier} · ${review.sire.farm_name}`:review.semen_stock?`${review.semen_stock.item} · ${review.semen_stock.number} · ${review.semen_stock.quantity} ${review.semen_stock.unit}`:`${t.origin}: ${review.command.sire_info}`}</Text><Text style={s.body}>{t.expected}: {date(review.expected_birth_date)}</Text>{!dairy&&<Text style={s.body}>{t.diagnosis}: {review.command.expected_diagnosis_date?date(review.command.expected_diagnosis_date):t.noDate}</Text>}{review.command.semen_dose_cost&&<Text style={s.body}>{dairyCopy.doseCost} {review.command.semen_dose_cost}</Text>}{review.command.inseminator&&<Text style={s.body}>{dairyCopy.inseminator} {review.command.inseminator}</Text>}{!!review.command.notes&&<Text style={s.body}>{review.command.notes}</Text>}</View><AgendaButton variant="primary" busy={busy} label={busy?w.loading:t.confirm} disabled={disabled} onPress={()=>void confirm()}/><AgendaButton label={t.edit} disabled={disabled} onPress={()=>setReview(null)}/></>:<>{!dairy&&<Text style={s.muted}>{t.scope}</Text>}
 <Text style={s.label}>{dairy?dairyCopy.matingMethod:t.type}</Text>
 <Controller control={control} name="mating_type" render={({field})=><View style={s.row}>{(dairy?options.types.filter(value=>value!=='iatf'):options.types).map(value=><AgendaButton key={value} label={t[value]} selected={field.value===value} disabled={disabled} onPress={()=>{
   if(field.value===value)return;
   field.onChange(value);setValue('sire_info','',{shouldDirty:true});setSire(null);setUseStock(false);setSemenLot(null);
 }}/>)}</View>}/>
 {type&&type!=='natural'&&stockAllowed&&<><Text style={s.label}>{dairyCopy.semenSource}</Text><View style={s.row}>
   <AgendaButton label={dairyCopy.externalSemen} selected={!useStock} disabled={disabled} onPress={()=>{setUseStock(false);setSemenLot(null);}}/>
   <AgendaButton label={dairyCopy.stockSemen} selected={useStock} disabled={disabled} onPress={()=>{setUseStock(true);setValue('sire_info','',{shouldDirty:true});}}/>
 </View></>}
 {dairy&&type&&input('mating_date',t.date)}
 {type==='natural'?<View style={{gap:6}}>{sire&&<Text style={s.body}>{t.sire}: {sire.identifier} · {sire.farm_name}</Text>}<AgendaButton label={t.choose} disabled={disabled} onPress={()=>setPicker(true)}/></View>:type&&<>
   {useStock?<>
     <AgendaButton label={dairyCopy.stockSemen} disabled={disabled||!z.iso.date().safeParse(matingDay).success||matingDay>options.today} onPress={()=>setSemenPicker(true)}/>
     {semenLot&&<><Text style={s.body}>{semenLot.label}</Text><Text style={s.label}>{dairyCopy.semenDoses}</Text>
       <TextInput style={s.input} accessibilityLabel={dairyCopy.semenDoses} value={semenQuantity} onChangeText={setSemenQuantity} keyboardType="decimal-pad" editable={!disabled} maxLength={11}/>
     </>}
   </>:<>{input('sire_info',dairy?dairyCopy.semenName:t.origin)}{dairy&&input('semen_dose_cost',dairyCopy.doseCost)}</>}
   {dairy&&input('inseminator',dairyCopy.inseminator)}
 </>}
 {!dairy&&<>{input('mating_date',t.date)}{input('expected_diagnosis_date',t.diagnosis)}{input('notes',t.notes)}</>}
 <AgendaButton variant="primary" busy={busy} label={busy?w.loading:t.review} disabled={disabled} onPress={()=>void handleSubmit(prepare,()=>setMessage(t.invalid))()}/></>}{!!message&&<Text accessibilityRole="alert" style={s.error}>{message}</Text>}{(unknown||blocked)&&<AgendaButton label={t.check} onPress={()=>router.push({pathname:'/cattle/[production]/reproduction-history',params:{production,id:options.animal.id,farm:options.animal.farm}})}/>}</ScrollView></KeyboardAvoidingView>{picker&&<SirePicker production={production} onClose={()=>setPicker(false)} onSelect={value=>{setSire(value);setPicker(false);}}/>}{semenPicker&&<SemenPicker date={matingDay} onClose={()=>setSemenPicker(false)}
   onSelect={lot=>{setSemenLot(lot);setSemenQuantity('1');setSemenPicker(false);setValue('sire_info','',{shouldDirty:true});}}/>}</AgendaShell>;
}
