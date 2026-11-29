import {Linking,View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {parseApiUrl} from '../../config/environment';
import {ActionGroup,ActionRow,ListRow,Notice,SectionLabel} from '../../components/mobile';
import {improvementTone} from './contracts';
import {docsMessages} from './messages';

const open=(path:string)=>{const site=parseApiUrl(process.env.EXPO_PUBLIC_SITE_URL??'https://fazendamais.com',__DEV__);if(site)void Linking.openURL(new URL(path,site).href).catch(()=>undefined);};

/** Profile → documentation favorites and improvement protocols (read here; the documentation opens on the web). */
export function ProfileDocs(){
 const {controller,language}=useAuth();const t=docsMessages[language];
 const q=useQuery({queryKey:['profile-docs'],queryFn:async({signal})=>{const [favorites,requests]=await Promise.all([controller.wikiFavorites(signal),controller.improvementRequests(signal)]);return {favorites,requests};}});
 const day=(value:string)=>new Date(value).toLocaleDateString(language);
 return <View style={{gap:8}}>
  <SectionLabel title={t.favorites}/>
  {q.isError?<Notice tone="danger" text={t.failed}/>:q.data&&!q.data.favorites.length?<Notice tone="neutral" text={t.noFavorites}/>:
   q.data?.favorites.map(row=><ListRow key={row.slug} meta={row.book_name} title={row.title} onPress={()=>open(`/ajuda/artigos/${row.slug}`)}/>)}
  <SectionLabel title={t.requests}/>
  {q.isError?null:q.data&&!q.data.requests.length?<Notice tone="neutral" text={t.noRequests}/>:
   q.data?.requests.map(row=><ListRow key={row.id} meta={`${row.protocol} · ${day(row.created_at)}`} title={row.title} subtitle={row.status_note||undefined} status={{label:t.status[row.status],tone:improvementTone(row.status)}}/>)}
  <ActionGroup>
   <ActionRow label={t.newRequest} onPress={()=>open('/ajuda/sugestao')}/>
   <ActionRow label={t.openDocs} onPress={()=>open('/ajuda')}/>
  </ActionGroup>
 </View>;
}
