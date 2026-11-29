import {useRef,useState} from 'react';
import {KeyboardAvoidingView,Linking,Platform,ScrollView,Text,TextInput,View} from 'react-native';
import {CameraView,useCameraPermissions,type BarcodeScanningResult} from 'expo-camera';
import {useRouter} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {draftStore,useDraftScope} from '../drafts/useLocalDraft';
import {notifyDrafts} from '../drafts/store';
import {queueInspection} from '../offline/inspectionOutbox';
import {AgendaButton,Busy,styles as s} from '../agenda/ui';
import {AgendaFormShell as AgendaShell} from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {radius} from '../../theme/tokens';
import {qrFailure,tankDestination,tokenFromCode,type InspectionResult,type QrFailure,type QrTarget} from './contracts';
import {qrMessages} from './messages';

const RESULTS:InspectionResult[]=['ok','attention','failure'];
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const status=(error:unknown)=>isAxiosError(error)?error.response?.status??null:null;
const offline=(error:unknown)=>(error as {key?:string})?.key==='offline'||isAxiosError(error)&&!error.response;

/** Reads a QR label, confirms item and farm and opens the allowed quick entry (plan section 13). */
export function QrScanScreen(){
 const {controller,language}=useAuth();const router=useRouter();const scope=useDraftScope();
 const t=qrMessages[language],w=workspaceMessages[language];
 const [permission,requestPermission]=useCameraPermissions();
 const [target,setTarget]=useState<QrTarget|null>(null);
 const [failure,setFailure]=useState<QrFailure|'notOurs'|null>(null);
 const [reading,setReading]=useState(false);
 const [manual,setManual]=useState('');
 const [result,setResult]=useState<InspectionResult>('ok');
 const [notes,setNotes]=useState('');
 const [saving,setSaving]=useState(false);
 const [saved,setSaved]=useState<false|'sent'|'queued'>(false);
 const [saveError,setSaveError]=useState('');
 const requestKey=useRef(randomUUID());
 const busy=useRef(false);
 const back=()=>router.canGoBack()?router.back():router.replace('/');

 const read=async(code:string)=>{
  if(busy.current)return;
  const token=tokenFromCode(code);
  if(!token){setFailure('notOurs');return;}
  busy.current=true;setReading(true);setFailure(null);
  try{setTarget(await controller.resolveQr(token));}
  catch(error){setFailure(qrFailure(status(error),offline(error)));}
  finally{busy.current=false;setReading(false);}
 };
 const reset=()=>{setTarget(null);setFailure(null);setSaved(false);setNotes('');setResult('ok');setSaveError('');requestKey.current=randomUUID();};
 const save=async()=>{
  if(!target||target.kind==='tank')return;
  if(result!=='ok'&&notes.trim().length<5){setSaveError(t.notesRequired);return;}
  setSaving(true);setSaveError('');
  // The same request_key on a retry makes the server answer with the first record (no duplicate).
  const input={kind:target.kind,object_id:target.object_id,result,notes:notes.trim(),date:today(),qr_label:target.id,request_key:requestKey.current};
  try{await controller.recordInspection(input);setSaved('sent');}
  catch(error){
   // Without network the inspection waits in the send queue with the same request_key (no duplicate later).
   if(offline(error)&&scope){try{await queueInspection(draftStore,scope,{input,label:`${t.kind[target.kind]} · ${target.name}`,farm:target.farm});notifyDrafts();setSaved('queued');return;}catch{/* fall through */}}
   setSaveError(offline(error)?t.failure.offline:t.saveFailed);
  }
  finally{setSaving(false);}
 };

 const scanner=()=>{
  if(!permission)return <Busy label={w.loading}/>;
  if(!permission.granted)return <View style={[s.card,{gap:8}]}><Text style={s.body}>{permission.canAskAgain?t.permission:t.denied}</Text>
   {permission.canAskAgain?<AgendaButton variant="primary" label={t.allow} onPress={()=>void requestPermission()}/>:<AgendaButton label={t.settings} onPress={()=>void Linking.openSettings()}/>}</View>;
  return <View style={{aspectRatio:1,width:'100%',maxWidth:420,alignSelf:'center',overflow:'hidden',borderRadius:radius.lg}}>
   <CameraView style={{flex:1}} facing="back" barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={reading?undefined:(scan:BarcodeScanningResult)=>void read(scan.data)} accessibilityLabel={t.hint}/>
  </View>;
 };

 return <AgendaShell title={t.title} backLabel={w.back} onBack={back} layout="form"><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
  <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {!target&&<>
    <Text style={s.muted}>{t.hint}</Text>
    {scanner()}
    {reading&&<Busy label={t.reading}/>}
    {failure&&<Text style={s.error} accessibilityRole="alert">{failure==='notOurs'?t.notOurs:t.failure[failure]}</Text>}
    <View style={{gap:6}}><Text style={s.label}>{t.manual}</Text>
     <TextInput accessibilityLabel={t.manual} style={s.input} value={manual} onChangeText={setManual} autoCapitalize="none" autoCorrect={false} maxLength={200} onSubmitEditing={()=>void read(manual)}/>
     <Text style={s.muted}>{t.manualHint}</Text>
     <AgendaButton label={t.open} disabled={!manual.trim()||reading} onPress={()=>void read(manual)}/></View>
   </>}
   {target&&<>
    <View style={[s.card,{gap:4}]}>
     <Text style={s.muted}>{t.kind[target.kind]} · {target.farm.name}</Text>
     <Text style={s.heading}>{target.name}</Text>
     <Text style={s.muted}>{t.confirm}</Text>
    </View>
    {target.kind==='tank'?<AgendaButton variant="primary" label={t.openTank} onPress={()=>router.push(tankDestination(target))}/>
     :saved?<><Text style={s.title} accessibilityRole="alert">{saved==='queued'?t.queuedOffline:t.saved}</Text></>
     :<>
      <Text style={s.label}>{t.result}</Text>
      <View style={s.row}>{RESULTS.map(value=><AgendaButton key={value} label={t.results[value]} selected={result===value} disabled={saving} onPress={()=>setResult(value)}/>)}</View>
      <View style={{gap:6}}><Text style={s.label}>{t.notes}{result!=='ok'?' *':''}</Text>
       <TextInput accessibilityLabel={t.notes} style={[s.input,{minHeight:90,textAlignVertical:'top'}]} value={notes} onChangeText={setNotes} multiline maxLength={2000} editable={!saving}/></View>
      <Text style={s.muted}>{t.today}</Text>
      {!!saveError&&<Text style={s.error} accessibilityRole="alert">{saveError}</Text>}
      <AgendaButton variant="primary" busy={saving} label={saving?t.saving:t.save} disabled={saving} onPress={()=>void save()}/>
     </>}
    <AgendaButton label={t.again} disabled={saving} onPress={reset}/>
   </>}
  </ScrollView></KeyboardAvoidingView></AgendaShell>;
}
