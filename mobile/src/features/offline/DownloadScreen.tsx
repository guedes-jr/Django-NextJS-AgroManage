import {useCallback,useEffect,useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles as s} from '../agenda/ui';
import {AgendaFormShell as AgendaShell} from '../workspace/AppShell';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {workspaceMessages} from '../workspace/messages';
import {SNAPSHOT_MAX_AGE_MS} from './contracts';
import {downloadMessages,fill} from './downloadMessages';
import type {FarmManifest} from './farmDownload';

/** Download herd and stock of the selected farm for field work without a connection. */
export function DownloadScreen(){
 const {state,controller,language}=useAuth();const {farm}=useWorkspace();const router=useRouter();
 const t=downloadMessages[language],w=workspaceMessages[language];
 const offline=state.status==='signedIn'&&!!state.offline;
 const [manifest,setManifest]=useState<FarmManifest|null>(null);const [progress,setProgress]=useState<[number,number]|null>(null);const [notice,setNotice]=useState('');const [now,setNow]=useState(()=>Date.now());
 const refresh=useCallback(async()=>{if(farm)setManifest(await controller.farmDownloadManifest(farm.id));},[controller,farm]);
 useEffect(()=>{let active=true;if(farm)void controller.farmDownloadManifest(farm.id).then(value=>{if(active)setManifest(value);});return()=>{active=false;};},[controller,farm]);
 const back=()=>router.canGoBack()?router.back():router.replace('/');
 const datasets=controller.farmDownloadDatasets();
 const when=(value:number)=>new Date(value).toLocaleString(language);
 const download=async()=>{if(!farm||progress)return;setNotice('');setProgress([0,datasets.length]);
  try{const result=await controller.downloadFarm(farm,(done,total)=>setProgress([done,total]));setManifest(result);setNow(Date.now());setNotice(result.datasets.some(item=>item.failed)?t.error:t.done);}
  catch{setNotice(t.error);}finally{setProgress(null);}};
 const remove=async()=>{if(!farm)return;await controller.removeFarmDownload(farm.id);setManifest(null);setNotice(t.removed);void refresh();};
 if(!farm)return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><View style={s.content}><Text style={s.body}>{t.noFarm}</Text></View></AgendaShell>;
 return <AgendaShell title={t.title} backLabel={w.back} onBack={back}><ScrollView contentContainerStyle={s.content}>
  <Text style={s.title}>{farm.name}</Text>
  <Text style={s.body}>{t.intro}</Text>
  {datasets.map(dataset=>{const item=manifest?.datasets.find(entry=>entry.dataset===dataset);const expired=!!item?.updatedAt&&now-item.updatedAt>SNAPSHOT_MAX_AGE_MS;
   return <View key={dataset} style={[s.card,{gap:4}]}>
    <Text style={s.body}>{t.datasets[dataset]}</Text>
    <Text style={[s.muted,{fontVariant:['tabular-nums']}]}>{item?.updatedAt?`${fill(t.updated,{date:when(item.updatedAt)})} · ${fill(t.records,{count:item.count})}`:t.never}</Text>
    {expired&&<Text style={s.error}>{t.expired}</Text>}
    {item?.failed&&<Text style={s.error}>{t.failed}</Text>}
    {item?.truncated&&<Text style={s.muted}>{t.truncated}</Text>}
   </View>;})}
  {offline&&<Text style={s.muted}>{t.offline}</Text>}
  {!!progress&&<Text style={s.body} accessibilityLiveRegion="polite">{fill(t.downloading,{done:progress[0],total:progress[1]})}</Text>}
  {!!notice&&<Text style={notice===t.error?s.error:s.badge} accessibilityRole="alert">{notice}</Text>}
  <AgendaButton variant="primary" busy={!!progress} label={manifest?t.update:t.download} disabled={offline||!!progress||!datasets.length} onPress={()=>void download()}/>
  {!!manifest&&<AgendaButton label={t.remove} disabled={!!progress} onPress={()=>void remove()}/>}
 </ScrollView></AgendaShell>;
}
