import {SettingsBanner} from '../workspace/SettingsBanner';
import {useCallback,useState} from 'react';
import {FlatList,Linking,RefreshControl,StyleSheet,Text,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {useAuth} from '../auth/AuthProvider';
import {AgendaShell} from '../workspace/AppShell';
import {workspaceMessages} from '../workspace/messages';
import {parseApiUrl} from '../../config/environment';
import {colors,space,type} from '../../theme/tokens';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {EmptyState,ErrorState,FilterChips,IconTile,KpiStrip,ListRow,SearchBar,SelectChip,SectionLabel,BottomSheet,SheetOption,SkeletonList,WebFallback,mobileStyles as ms} from '../../components/mobile';
import {HomeIcon} from '../home/HomeIcon';
import {canManageMembers,canReadTeam,filterMembers,memberRoles,type Member} from './contracts';
import {teamDashboardMessages,teamMessages} from './messages';

async function openWeb(){const site=parseApiUrl(process.env.EXPO_PUBLIC_SITE_URL??'https://fazendamais.com',__DEV__);if(!site)throw Error('site');await Linking.openURL(new URL('/home/usuarios',site).href);}
export function TeamScreen(){
 const {state,controller,language}=useAuth();const router=useRouter();const t=teamMessages[language],w=workspaceMessages[language],copy=teamDashboardMessages[language];
 // Admin and manager open every contracted segment; operator and veterinarian only those enabled in Membros.
 const segmentSummary=(item:Member)=>item.role==='admin'||item.role==='manager'?t.allSegments:(item.segments?.length?item.segments.map(code=>t.segmentNames[code]??code).join(', '):t.noSegments);
 const allowed=state.status==='signedIn'&&canReadTeam(state.session.user);
 const manage=state.status==='signedIn'&&canManageMembers(state.session.user);
 const [moreActivity,setMoreActivity]=useState(false);
 const activity=useQuery({queryKey:['team-member-activity',moreActivity],enabled:manage,queryFn:({signal})=>controller.memberActivity(moreActivity?20:3,signal)});
 const q=useQuery({queryKey:['team-members'],enabled:allowed,queryFn:({signal})=>controller.teamMembers(signal)});
 const {refetch}=q;const refetchActivity=activity.refetch;useFocusEffect(useCallback(()=>{if(allowed)void refetch();if(manage)void refetchActivity();},[allowed,manage,refetch,refetchActivity]));
 const [search,setSearch]=useState('');const [role,setRole]=useState<''|Member['role']>('');const [active,setActive]=useState<'active'|'inactive'|'all'>('active');const [sheet,setSheet]=useState(false);const [refreshing,setRefreshing]=useState(false);const [linkFailed,setLinkFailed]=useState(false);
 const all=q.data??[];const rows=filterMembers(all,{search,role,active:active==='all'?undefined:active==='active'});
 const count=(r:Member['role'])=>all.filter(m=>m.is_active&&m.role===r).length;
 const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'?';
 const header=<View style={ms.header}>
  <SettingsBanner title={t.title} subtitle={t.subtitle} icon="group" rural/>
  <KpiStrip items={[
   {key:'active',label:copy.active,value:q.data?String(all.filter(member=>member.is_active).length):'—',selected:active==='active'&&!role,onPress:()=>{setActive('active');setRole('');}},
   {key:'inactive',label:copy.inactive,value:q.data?String(all.filter(member=>!member.is_active).length):'—',selected:active==='inactive'&&!role,onPress:()=>{setActive('inactive');setRole('');}},
   {key:'admins',label:copy.admins,value:q.data?String(count('admin')):'—',selected:active==='active'&&role==='admin',onPress:()=>{setActive('active');setRole('admin');}},
  ]}/>
  {manage&&<View style={ui.card}>
   <SectionLabel title={t.createTitle}/>
   <Text style={type.meta}>{copy.createHint}</Text>
   <AgendaButton variant="primary" label={t.newMember} onPress={()=>router.push('/team/new')}/>
  </View>}
  <SectionLabel title={copy.list}/>
  <SearchBar value={search} onChange={setSearch} placeholder={t.search} language={language} debounce={150}/>
  <FilterChips value={active} onChange={setActive} options={[{value:'active',label:t.active},{value:'inactive',label:t.inactive},{value:'all',label:t.all}]}
   trailing={<SelectChip label={t.role} value={role?t.roles[role]:undefined} active={!!role} onPress={()=>setSheet(true)}/>}/>
 </View>;
 const footer=<View style={ms.header}>
  {manage&&<View style={ui.card}>
   <SectionLabel title={copy.activity}/>
   {activity.isPending?<SkeletonList rows={2}/>:activity.isError?
    <ErrorState message={copy.activityError} language={language} onRetry={()=>void activity.refetch()}/>:
    !activity.data?.length?<Text style={type.meta}>{copy.noActivity}</Text>:<>
     {activity.data.map(event=>{
      const name=all.find(member=>member.id===event.object_id)?.full_name||copy.member;
      const message=(event.action==='create'?copy.memberCreated:copy.memberUpdated).replace('{name}',name);
      return <View key={event.id} style={styles.activity}><Text style={type.body}>{message}</Text>
       <Text style={type.meta}>{new Date(event.created_at).toLocaleString(language,{dateStyle:'short',timeStyle:'short'})}</Text></View>;
     })}
     <AgendaButton label={moreActivity?copy.recent:copy.more} onPress={()=>setMoreActivity(value=>!value)}/>
    </>}
  </View>}
  <View style={ui.card}><SectionLabel title={copy.help}/><AgendaButton label={copy.help} onPress={()=>router.push('/support')}/></View>
  <WebFallback hint={t.webHint} label={t.web} failed={linkFailed?w.failedLink:undefined} onPress={()=>{setLinkFailed(false);void openWeb().catch(()=>setLinkFailed(true));}}/>
 </View>;
 return <AgendaShell title={t.title} onBack={()=>router.canGoBack()?router.back():router.replace('/profile')}>{!allowed?<View style={ms.list}><EmptyState title={w.noAccess}/></View>:<>
  <FlatList<Member> data={rows} keyExtractor={m=>m.id} contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" ListHeaderComponent={header}
   refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async()=>{setRefreshing(true);try{await Promise.all([refetch(),...(manage?[refetchActivity()]:[])]);}finally{setRefreshing(false);}}} tintColor={colors.primary} colors={[colors.primary]}/>}
   renderItem={({item})=><ListRow meta={item.email} title={item.full_name||item.email} valueCaption={item.is_active?t.active:t.inactive} subtitle={[item.organization_responsible?t.responsible:null,segmentSummary(item),item.operator_read_only?t.readOnly:null,item.phone||null].filter(Boolean).join(' · ')||undefined} status={{label:t.roles[item.role]??item.role,tone:item.role==='admin'?'info':item.role==='manager'?'success':'neutral'}} leading={<IconTile tone="brand"><HomeIcon name="group" size={20} color={colors.primary}/></IconTile>} onPress={manage?()=>router.push(`/team/${item.id}`):undefined} accessibilityLabel={`${initials(item.full_name)} ${item.full_name}. ${t.roles[item.role]}`}/>}
   ListEmptyComponent={q.isPending?<SkeletonList/>:q.isError?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:<EmptyState title={t.empty}/>}
   ListFooterComponent={footer}/>

  <BottomSheet visible={sheet} title={t.all} onClose={()=>setSheet(false)} language={language}>
   <SheetOption label={t.all} selected={!role} onPress={()=>{setRole('');setSheet(false);}}/>
   {memberRoles.map(r=><SheetOption key={r} label={t.roles[r]??r} selected={role===r} onPress={()=>{setRole(r);setSheet(false);}}/>)}
  </BottomSheet>
 </>}</AgendaShell>;
}

const styles=StyleSheet.create({
 activity:{gap:space.xs,paddingVertical:space.sm,borderBottomWidth:1,borderColor:colors.borderSoft},
});
