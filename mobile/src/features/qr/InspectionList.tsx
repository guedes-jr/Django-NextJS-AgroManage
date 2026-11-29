import {Text,View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {StatusPill,styles as s} from '../agenda/ui';
import {SectionLabel} from '../../components/mobile';
import {canReadInspections} from './contracts';
import {qrMessages} from './messages';

const TONE={ok:'success',attention:'warning',failure:'danger'} as const;

/** Latest field inspections of a batch or equipment (managers and administrators). */
export function InspectionList({kind,objectId}:{kind:'asset'|'batch';objectId:string}){
 const {state,controller,language}=useAuth();const t=qrMessages[language];
 const allowed=state.status==='signedIn'&&canReadInspections(state.session.user.access.role);
 const q=useQuery({queryKey:['inspections',kind,objectId],enabled:allowed,queryFn:({signal})=>controller.inspections(kind,objectId,signal)});
 if(!allowed)return null;
 return <View style={{gap:8}}>
  <SectionLabel title={t.history}/>
  {q.isPending?<Text style={s.muted}>{t.reading}</Text>:q.isError||!q.data?<Text style={s.muted}>{t.historyFailed}</Text>:!q.data.length?<Text style={s.muted}>{t.historyEmpty}</Text>:
   q.data.slice(0,10).map(row=><View key={row.id} style={[s.card,{gap:4}]}>
    <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8}}>
     <Text style={[s.body,{fontVariant:['tabular-nums']}]}>{new Date(`${row.date}T12:00:00`).toLocaleDateString(language)}{row.created_by?` · ${row.created_by}`:''}</Text>
     <StatusPill label={t.results[row.result]} tone={TONE[row.result]}/>
    </View>
    {!!row.notes&&<Text style={s.muted}>{row.notes}</Text>}
   </View>)}
 </View>;
}
