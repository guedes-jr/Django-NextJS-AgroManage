import {useEffect,useId,useMemo,useRef,useState,type ComponentRef} from 'react';
import {queueFeeding} from '../offline/feedingOutbox';
import {outboxMessages} from '../offline/outboxMessages';
import {notifyDrafts} from '../drafts/store';
import {Alert,Keyboard,KeyboardAvoidingView,Platform,ScrollView,Text,TextInput,View} from 'react-native';
import {useLocalSearchParams,usePreventRemove,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Controller,useForm,useWatch} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {randomUUID} from 'expo-crypto';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {workspaceMessages} from '../workspace/messages';
import { AgendaButton, Busy, styles as s } from '../agenda/ui';
import { AgendaFormShell as AgendaShell } from '../workspace/AppShell';
import type {Production} from '../cattle/contracts';
import {FeedingSaveUnconfirmed} from '../../services/authApi';
import {feedingFormulaSchema,feedingProductSchema,canWriteDailyFeeding,feedingBatchPage,feedingDraftSchema,feedingCommand,type FeedingBatch,type FeedingCommand,type FeedingDraft,type FeedingProduct,type FeedingFormula} from './contracts';
import {feedingMessages} from './messages';
import {feedingRoute} from './FeedingScreens';
import {FeedingPicker} from './FeedingPicker';
import {z} from 'zod';
import {draftStore,useDraftScope,useLocalDraft} from '../drafts/useLocalDraft';
import {DraftNotice} from '../drafts/DraftScreens';
import {textDraft} from '../drafts/contracts';
const feedingLocalDraft=textDraft({quantity_kg:z.string().max(20),notes:z.string().max(1000),selection:z.union([feedingFormulaSchema.strict(),feedingProductSchema.strict()]).nullable()});
export function FeedingFormScreen(){
 const params=useLocalSearchParams();const route=feedingRoute.safeParse(params);const instance=useId();const {state,controller,language}=useAuth();const t=feedingMessages[language],w=workspaceMessages[language],router=useRouter();const allowed=route.success&&state.status==='signedIn'&&canWriteDailyFeeding(state.session.user);
 const q=useQuery({queryKey:['feeding-form',instance,params.batch,params.production,params.farm],enabled:allowed,staleTime:0,gcTime:0,refetchOnWindowFocus:false,refetchOnReconnect:false,networkMode:'always',queryFn:async({signal})=>{if(!route.success)throw Error('route');const data=feedingBatchPage.parse(await controller.dailyFeeding({...route.data,resource:'batches',page:1,search:''},signal));if(!data.results[0])throw Error('scope');return {batch:data.results[0],day:data.date};}});
 const back=()=>router.canGoBack()?router.back():router.replace('/feeding');
 if(!allowed||q.isError)return <AgendaShell title={t.launch} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.error}>{allowed?t.selectionChanged:w.noAccess}</Text>{allowed&&<AgendaButton label={w.retry} onPress={()=>void q.refetch()}/>}</View></AgendaShell>;
 if(q.isPending||q.isFetching)return <AgendaShell title={t.launch} backLabel={w.back} onBack={back}><Busy label={w.loading}/></AgendaShell>;
 return <FeedingEditor batch={q.data.batch} day={q.data.day} production={route.data.production}/>;
}
function FeedingEditor({batch,day,production}:{batch:FeedingBatch;day:string;production:Production}){
 const {controller,language,state}=useAuth();const scope=useDraftScope();const offline=state.status==='signedIn'&&!!state.offline;const t=feedingMessages[language],w=workspaceMessages[language],router=useRouter(),client=useQueryClient();
 const {control,handleSubmit,reset,getValues,formState:{isDirty}}=useForm<FeedingDraft>({resolver:zodResolver(feedingDraftSchema),defaultValues:{quantity_kg:'',notes:''}});
 const [selection,setSelection]=useState<FeedingProduct|FeedingFormula|null>(null),[picker,setPicker]=useState<'products'|'formulas'|null>(null),[review,setReview]=useState<FeedingCommand|null>(null),[unknown,setUnknown]=useState(false),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[discarding,setDiscarding]=useState(false),[saved,setSaved]=useState<string|null>(null);const lock=useRef(false),scroll=useRef<ComponentRef<typeof ScrollView>>(null);
 // Local draft of what is being typed for this batch; the review, key and send stay online.
 const draft=useLocalDraft({feature:'daily-feeding',context:`${production}:${batch.id}`,schema:feedingLocalDraft,enabled:true,onRestore:({selection:kept,...rest})=>{reset(rest,{keepDefaultValues:true});if(kept)setSelection(kept);}});
 const draftRoute=useMemo(()=>({pathname:'/feeding/form',params:{batch:batch.id,farm:batch.farm,production},farm:null}),[batch.id,batch.farm,production]);
 const watched=useWatch({control});
 const {ready:draftReady,schedule}=draft;const draftTitle=`${batch.batch_code}${selection?` · ${selection.name}`:''}`;
 useEffect(()=>{if(draftReady&&!saved&&(isDirty||selection))schedule({...getValues(),selection},draftTitle,draftRoute);},[watched,selection,draftReady,saved,isDirty,schedule,getValues,draftTitle,draftRoute]);
 const keepDraft=draft.enabled&&!['error','tooLarge'].includes(draft.status.state);
 useEffect(()=>{if(!review&&!saved)return;const frame=requestAnimationFrame(()=>scroll.current?.scrollTo({y:0,animated:false}));return()=>cancelAnimationFrame(frame);},[review,saved]);
 usePreventRemove(!saved&&!discarding&&(((isDirty||!!selection)&&!keepDraft)||busy||unknown),({repeat})=>{if(lock.current)return;const leave=()=>{setDiscarding(true);repeat();};const body=unknown?t.unknownLeave:t.discardBody;if(Platform.OS==='web'){if(window.confirm(`${t.discard}\n${body}`))leave();}else Alert.alert(t.discard,body,[{text:t.keep,style:'cancel'},{text:t.leave,style:'destructive',onPress:leave}]);});
 const back=()=>{if(!lock.current){if(router.canGoBack())router.back();else router.replace('/feeding');}};
 const makeReview=(draft:FeedingDraft)=>{if(!selection){setMessage(t.invalid);return;}Keyboard.dismiss();setMessage('');setReview(feedingCommand(batch,production,day,draft,selection,randomUUID()));setSent(false);};
 const submit=async(reconcile=false)=>{if(lock.current||saved||!review||unknown&&!reconcile||sent&&!unknown)return;lock.current=true;setBusy(true);setMessage('');Keyboard.dismiss();
  // Without network the confirmed review waits in the send queue with its request_key (sent once later).
  if(offline&&scope&&!reconcile){try{await queueFeeding(draftStore,scope,review,selection?.name??t.title);notifyDrafts();void draft.discard();setSaved(outboxMessages[language].queued);}catch{setMessage(t.failed);}finally{lock.current=false;setBusy(false);}return;}
  try{setSent(true);const receipt=await controller.saveDailyFeeding(review,reconcile);setSaved(receipt.id);void draft.discard();setUnknown(false);for(const key of ['feeding','feeding-batch','feeding-deliveries','inventory','inventory-summary','inventory-detail','inventory-lots','inventory-lot-detail','inventory-movements'])void client.invalidateQueries({queryKey:[key]});}
  catch(error){if(error instanceof FeedingSaveUnconfirmed){setUnknown(true);setMessage(t.unknown);draft.markUnconfirmed({...getValues(),selection},draftTitle,draftRoute);}else if(isAxiosError(error)){const detail=error.response?.data?.error?.detail??error.response?.data;const flat=(v:unknown):string[]=>typeof v==='string'?[v]:Array.isArray(v)?v.flatMap(flat):v&&typeof v==='object'?Object.values(v).flatMap(flat):[];setMessage(flat(detail).join(' ').slice(0,1000)||t.failed);}else setMessage(t.selectionChanged);}
  finally{lock.current=false;setBusy(false);}};
 const context={production,batch:batch.id,farm:batch.farm};const disabled=busy||unknown||!!saved||!draft.ready;
 return <AgendaShell title={t.launch} backLabel={w.back} onBack={back}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><View style={s.card}><Text style={s.heading}>{batch.batch_code}</Text><Text style={s.body}>{batch.farm_name} · {t[production]}</Text><Text style={s.body}>{t.heads}: {batch.head_count}</Text><Text style={s.body}>{t.today}: {new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`))}</Text><Text style={s.body}>{t.supplied}: {new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(batch.supplied_kg))} kg</Text></View>
 {saved?<><Text accessibilityRole="alert" style={s.title}>{t.saved}</Text><Text selectable style={s.muted}>{saved}</Text><AgendaButton label={t.check} onPress={()=>router.replace({pathname:'/feeding/batch',params:context})}/></>:review?<><View style={s.card}><Text style={s.title}>{selection?.name}</Text>{selection&&'item_name' in selection&&<Text style={s.body}>{t.product}: {selection.item_name}</Text>}<Text style={s.title}>{t.quantity}: {new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(review.quantity_kg))}</Text>{!!review.notes&&<Text style={s.body}>{review.notes}</Text>}<Text selectable style={s.muted}>{t.key}: {review.request_key}</Text></View><Text style={s.muted}>{t.stock}</Text><Text style={s.muted}>{t.scope}</Text>{offline&&<Text style={s.muted}>{outboxMessages[language].offlineNote}</Text>}<AgendaButton variant="primary" busy={busy} label={busy?w.loading:offline?outboxMessages[language].queue:t.confirm} disabled={disabled||sent} onPress={()=>void submit()}/>{!unknown&&<AgendaButton label={t.change} disabled={busy} onPress={()=>{setReview(null);setSent(false);setMessage('');}}/>}{unknown&&<><Text style={s.muted}>{t.retryHint}</Text><AgendaButton label={t.reconcile} disabled={busy} onPress={()=>void submit(true)}/><AgendaButton label={t.check} disabled={busy} onPress={()=>router.push({pathname:'/feeding/batch',params:context})}/></>}</>:<><Text style={s.muted}>{t.scope}</Text>{draft.enabled&&<DraftNotice draft={draft} language={language} onDiscard={()=>{void draft.discard();reset();setSelection(null);}}/>}{selection&&<View style={s.card}><Text style={s.title}>{selection.name}</Text>{'item_name' in selection&&<Text style={s.body}>{t.product}: {selection.item_name}</Text>}</View>}<View style={s.row}><AgendaButton label={t.chooseProduct} disabled={disabled} onPress={()=>setPicker('products')}/><AgendaButton label={t.chooseFormula} disabled={disabled} onPress={()=>setPicker('formulas')}/></View>{(['quantity_kg','notes'] as const).map(name=><View key={name} style={{gap:6}}><Text style={s.label}>{name==='quantity_kg'?t.quantity:t.notes}</Text><Controller control={control} name={name} render={({field,fieldState})=><TextInput accessibilityLabel={name==='quantity_kg'?t.quantity:t.notes} ref={field.ref} style={[s.input,fieldState.invalid&&{borderColor:'#9A3028'}]} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} keyboardType={name==='quantity_kg'?'decimal-pad':'default'} maxLength={name==='quantity_kg'?11:1000} multiline={name==='notes'} editable={!disabled}/>}/></View>)}<AgendaButton variant="primary" label={t.review} disabled={disabled} onPress={()=>void handleSubmit(makeReview,()=>setMessage(t.invalid))()}/></>}
 {!!message&&<Text accessibilityRole="alert" style={s.error}>{message}</Text>}{picker&&<FeedingPicker kind={picker} production={production} onClose={()=>setPicker(null)} onSelect={value=>{setSelection(value);setPicker(null);setMessage('');}}/>}</ScrollView></KeyboardAvoidingView></AgendaShell>;
}
