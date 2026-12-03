import {birthMessages} from './birthMessages';
import {matingMessages} from './matingMessages';
import {SemenPicker,type SemenLot} from './MatingScreen';
import {diagnosisMessages} from './diagnosisMessages';
import {useCallback,useEffect,useRef,useState,type RefObject} from 'react';
import {AccessibilityInfo,FlatList,RefreshControl,ScrollView,Text,TextInput,View} from 'react-native';
import {useFocusEffect,useLocalSearchParams,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {z} from 'zod';
import {useAuth} from '../auth/AuthProvider';
import {WorkspaceShell} from '../workspace/WorkspaceShell';
import {useWorkspace} from '../workspace/WorkspaceProvider';
import {workspaceMessages} from '../workspace/messages';
import { AgendaButton, styles as agendaStyles, type StatusTone } from '../agenda/ui';
import {canReadInventory} from '../inventory/contracts';
import {colors} from '../../theme/tokens';
import {DairyIcon} from './DairyIcon';
import {ActionGroup,ActionRow,DetailHeader,EmptyState,ErrorState,FilterChips,IconTile,InfoList,KpiStrip,ListFooter,ListRow,MetricGrid,PickerModal,ScreenIntro,SearchBar,SectionLabel,SkeletonList,mobileStyles as ms,mobileUiMessages} from '../../components/mobile';
import {useInfinitePages} from '../../components/mobile/useInfinitePages';
import { AgendaShell } from '../workspace/AppShell';
import {canReadCattle,canCreateCattle,productionSchema} from './contracts';
import {cattleMessages,cattleLabel} from './messages';
import {AnimalHistory} from './CattleScreens';
import {reproductionMessages} from './reproductionMessages';
import {agendaMessages} from '../agenda/messages';
import {calendarDay} from '../agenda/contracts';
import {protocolMessages} from './protocolMessages';
import type {ReproductionQuery,ReproductionAnimal} from './reproductionContracts';
import {DairyOverview,DairyPhaseKpis,DairyRecordPanel,stepText} from './DairyReproductionParts';
import {dairyReproductionMessages} from './dairyReproductionMessages';
const reproTone=(status:string):StatusTone=>status==='gestante'?'success':status==='coberta'?'info':status==='vazia'?'warning':'neutral';
type ReproductionPage=Awaited<ReturnType<ReturnType<typeof useAuth>['controller']['reproductionPage']>>;
function useReproductionRefresh(enabled:boolean,refetch:()=>unknown){
 useFocusEffect(useCallback(()=>{if(enabled)void refetch();},[enabled,refetch]));
}
function useLaunchScroll(enabled:boolean,listRef:RefObject<FlatList<ReproductionAnimal>|null>){
 const [target,setTarget]=useState<'procedures'|'form'|null>(null);
 const [proceduresTop,setProceduresTop]=useState<number|null>(null);
 const [formTop,setFormTop]=useState<number|null>(null);
 const offset=proceduresTop===null?null:target==='form'?(formTop===null?null:proceduresTop+formTop):proceduresTop;
 useEffect(()=>{
   if(!enabled||target===null||offset===null)return;
   let cancelled=false;
   let frame:number|undefined;
   const scroll=(reduceMotion:boolean)=>{
     if(cancelled)return;
     frame=requestAnimationFrame(()=>{
       listRef.current?.scrollToOffset({offset:Math.max(0,offset),animated:!reduceMotion});
       setTarget(null);
     });
   };
   void AccessibilityInfo.isReduceMotionEnabled().then(scroll,()=>scroll(false));
   return ()=>{cancelled=true;if(frame!==undefined)cancelAnimationFrame(frame);};
 },[enabled,target,offset,listRef]);
 return {setTarget,setProceduresTop,setFormTop};
}
export function ReproductionScreen(){
 const params=useLocalSearchParams(),route=z.object({production:productionSchema,farm:z.uuid().optional(),pending:z.literal('1').optional()}).safeParse(params);
 const {state,controller,language}=useAuth(),{farm}=useWorkspace(),router=useRouter(),t=reproductionMessages[language],c=cattleMessages[language],w=workspaceMessages[language];
 const queryClient=useQueryClient();
 const production=route.success?route.data.production:'beef',farmId=route.success?route.data.farm??farm?.id:undefined;const allowed=route.success&&state.status==='signedIn'&&canReadCattle(state.session.user);
 const startPending=route.success&&production==='dairy'&&route.data.pending==='1';
 const [group,setGroup]=useState<ReproductionQuery['group']>('all'),[search,setSearch]=useState(''),[pending,setPending]=useState(startPending);
 const [animalPicker,setAnimalPicker]=useState(false);
 const [mode,setMode]=useState<'summary'|'launch'|'browse'>(startPending?'browse':'summary');
 const dairy=production==='dairy';
 const summary=dairy&&mode==='summary';
 const launching=dairy&&mode==='launch';
 const listRef=useRef<FlatList<ReproductionAnimal>>(null);
 const launchScroll=useLaunchScroll(launching&&!animalPicker,listRef);
 const writer=state.status==='signedIn'&&canCreateCattle(state.session.user);
 const manager=state.status==='signedIn'&&['admin','manager'].includes(state.session.user.access.role);
 const base={production,farm:farmId,group,search,...(production==='dairy'&&pending?{pending:true}:{})};
 const dairyCopy=dairyReproductionMessages[language];
 const [agendaPages,setAgendaPages]=useState({farm:farmId,overdue:1,next_45_days:1});
 const visibleAgendaPages=agendaPages.farm===farmId?agendaPages:{farm:farmId,overdue:1,next_45_days:1};
 const agenda=useQuery({
   queryKey:['dairy-reproduction-agenda',farmId,visibleAgendaPages.overdue,visibleAgendaPages.next_45_days], enabled:allowed&&summary,
   queryFn:({signal})=>Promise.all((['overdue','next_45_days'] as const).map(period=>controller.dairyReproductionAgenda(farmId,period,signal,visibleAgendaPages[period]))),
 });
 const {refetch:refreshAgenda}=agenda;
 const listEnabled=allowed&&(!launching||animalPicker);
 const list=useInfinitePages<ReproductionAnimal>({queryKey:['cattle-reproduction','infinite',base],enabled:listEnabled,fetchPage:(page,signal)=>controller.reproductionPage({...base,page},signal)});
 const {refetch}=list;
 useReproductionRefresh(listEnabled,refetch);
 useReproductionRefresh(allowed&&summary,refreshAgenda);
 const first=list.data?.pages[0] as ReproductionPage|undefined;
 const phaseOptions=first&&[{value:'all' as const,label:t.all},...first.groups.map(value=>({value,label:t.groups[value]??value,count:first.summary[value]}))];
 const diagnosis=diagnosisMessages[language];
 const [groupMode,setGroupMode]=useState<'diagnosis'|'dry_off'|'birth'|'mating'|null>(null);
 const groupLabel=(procedure:NonNullable<typeof groupMode>)=>procedure==='diagnosis'
   ? (language==='en'?'Group pregnancy diagnosis':language==='es'?'Diagnóstico de gestación grupal':'Diagnóstico coletivo de gestação')
   : procedure==='dry_off'
   ? (language==='en'?'Group dry-off':language==='es'?'Secado grupal':'Secagem coletiva')
   : procedure==='birth'?(language==='en'?'Group calving':language==='es'?'Partos en grupo':'Partos em grupo')
   : (language==='en'?'Group breeding':language==='es'?'Cubrición grupal':'Cobertura coletiva');
 const calvingCopy=birthMessages[language];
 const groupEnabled=launching&&writer;
 const [selected,setSelected]=useState<ReproductionAnimal[]>([]);
 const [draftDate,setDraftDate]=useState<string|null>(null);
 const [result,setResult]=useState<'positive'|'negative'|null>(null);
 const [method,setMethod]=useState<'ai'|'iatf'|'natural'>('ai');
 const methodLabel=(value:'ai'|'iatf'|'natural')=>value==='natural'?(language==='en'?'Natural mating':'Monta natural'):value==='iatf'?'IATF':language==='en'?'AI':'IA';
 const [sireInfo,setSireInfo]=useState('');
 const [useStock,setUseStock]=useState(false);
 const [semenLot,setSemenLot]=useState<SemenLot|null>(null);
 const [semenQuantity,setSemenQuantity]=useState('1');
 const [semenPicker,setSemenPicker]=useState(false);
 const semenLabel=language==='en'?'Choose semen from stock':language==='es'?'Elegir semen del inventario':'Selecionar sêmen do estoque';
 const [groupNotes,setGroupNotes]=useState('');
 const [births,setBirths]=useState<Record<string,{outcome:'alive'|'stillborn';identifier:string;gender:'F'|'M'|null}>>({});
 const [review,setReview]=useState<{preview_token:string;animals:{id:string;identifier:string}[]}|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const lock=useRef(false);
 const selection=selected.filter(animal=>!farmId||animal.farm===farmId);
 const firstSelected=selection[0];
 const resetProcedure=()=>{
   setGroupMode(null);setReview(null);setDraftDate(null);setResult(null);setMethod('ai');setSireInfo('');
   setBirths({});setGroupNotes('');setUseStock(false);setSemenLot(null);setSemenQuantity('1');setSemenPicker(false);setMessage('');
   launchScroll.setFormTop(null);
 };
 const resetSelection=()=>{
   resetProcedure();setSelected([]);
 };
 const selectProcedure=(value:NonNullable<typeof groupMode>)=>{
   if(lock.current||value===groupMode)return;
   resetProcedure();
   setGroupMode(value);
   launchScroll.setTarget('form');
 };
 const selectMode=(value:typeof mode,phase:ReproductionQuery['group']='all')=>{
   if(lock.current||mode===value)return;
   resetSelection();launchScroll.setTarget(null);setAnimalPicker(false);setGroup(phase);setSearch('');setPending(false);setMode(value);
 };
 const selectGroup=(value:ReproductionQuery['group'])=>{
   if(lock.current||group===value)return;
   setGroup(value);
 };
 const ready=groupMode==='diagnosis'?!!result:groupMode==='dry_off'?!!groupNotes.trim():groupMode==='birth'?
   selection.every(animal=>{
     const birth=births[animal.id];
     return birth&&(birth.outcome==='stillborn'||!!birth.identifier.trim()&&!!birth.gender);
   }):useStock?!!semenLot&&Number(semenQuantity.replace(',','.'))>0:!!sireInfo.trim();
 const canReceive=(procedure:NonNullable<typeof groupMode>,animal:ReproductionAnimal)=>animal.gender==='F'&&(
   procedure==='diagnosis'?animal.reproductive_status==='coberta':
   procedure==='dry_off'?manager&&animal.is_lactating&&['Vaca','Matriz'].includes(animal.category):
   procedure==='birth'?animal.reproductive_status==='gestante':
   ['Vaca','Matriz','Novilha'].includes(animal.category)&&!['coberta','gestante'].includes(animal.reproductive_status));
 const procedures=['mating','diagnosis','dry_off','birth'] as const;
 const mixed=selection.some(animal=>animal.situation!==selection[0]?.situation);
 const common=procedures.filter(procedure=>selection.every(animal=>canReceive(procedure,animal)));
 const sameFarm=selection.every(animal=>animal.farm===selection[0]?.farm);
 const openAnimal=(animal:ReproductionAnimal)=>router.push({pathname:'/cattle/[production]/reproduction-detail',
   params:{production,id:animal.id,farm:animal.farm,...(launching?{launch:'1'}:{})}});
 const toggleAnimal=(animal:ReproductionAnimal)=>{
   resetProcedure();
   setSelected(selection.some(item=>item.id===animal.id)?selection.filter(item=>item.id!==animal.id):[...selection,animal]);
 };
 const today=first?.today??calendarDay();
 const day=draftDate??today;
 const saveGroup=async()=>{
   const farm=selection[0]?.farm;
   if(lock.current||!groupEnabled||!groupMode||!farm||!sameFarm||selection.length<2||!ready)return;
   if(!z.iso.date().safeParse(day).success){setMessage(diagnosis.invalid);return;}
   lock.current=true;setBusy(true);setMessage('');
   try{
     if(review){
       const response=await controller.dairyGroupDiagnosis({preview_token:review.preview_token},groupMode!=='diagnosis');
       if(!('count' in response)||response.count!==selection.length)throw Error('diagnosis result');
       resetSelection();
       setMessage(groupMode==='diagnosis'?diagnosis.saved:
         language==='en'?'Group procedure recorded.':language==='es'?'Procedimiento grupal registrado.':'Procedimento coletivo registrado.');
       void refetch();
       void refreshAgenda();
       if(semenLot){
         void queryClient.invalidateQueries({queryKey:['dairy-mating-semen']});
         void queryClient.invalidateQueries({queryKey:['dairy-reproduction-stock-alerts']});
       }
     }else{
       const target={farm,animals:selection.map(animal=>animal.id)};
       const response=groupMode==='diagnosis'&&result
         ? await controller.dairyGroupDiagnosis({...target,diagnosis_date:day,result})
         : await controller.dairyGroupDiagnosis({...target,operation:groupMode==='mating'?method:groupMode,
             date:day,sire_info:groupMode==='mating'?sireInfo:'',notes:groupNotes,
             ...(groupMode==='mating'&&semenLot?{semen_lot:semenLot.id,semen_quantity:semenQuantity.replace(',','.')} : {}),
             ...(groupMode==='birth'?{calvings:selection.map(animal=>{
               const birth=births[animal.id]!;
               return {animal:animal.id,outcome:birth.outcome,calf_identifier:birth.outcome==='alive'?birth.identifier:'',
                 calf_gender:birth.outcome==='alive'?birth.gender:null};
             })}:{})},true);
       if(!('preview_token' in response))throw Error('diagnosis preview');
       setDraftDate(day);setReview(response);launchScroll.setTarget('form');
     }
   }catch(error){
     const status=isAxiosError(error)?error.response?.status:undefined;
     if(status===409||status===404){
       setReview(null);setSelected([]);setMessage(review?diagnosis.unknown:diagnosis.changed);
       void refetch();void refreshAgenda();
     }else{
       setMessage(review&&(!status||status===408||status>=500)?diagnosis.unknown:diagnosis.failed);
     }
   }finally{
     lock.current=false;setBusy(false);
   }
 };
 const n=(v:number)=>new Intl.NumberFormat(language).format(v);
 const composition=[
   {label:t.groups.lactating??t.lactating,value:first?.summary.dairy_lactating_cows},
   {label:t.groups.dry??t.notLactating,value:first?.summary.dry},
   {label:language==='en'?'Other cows':language==='es'?'Otras vacas':'Outras vacas',value:first?.summary.dairy_other_cows},
   {label:t.groups.heifers??c.Novilha,value:first?.summary.heifers},
   {label:c.Bezerro,value:first?.summary.dairy_active_calves},
 ];
 const compositionTotal=composition.reduce((total,item)=>total+(item.value??0),0);
 const date=(value:string|null)=>value?new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`)):t.noDate;
 const header=<View style={ms.header}>
  <ScreenIntro title={t.title} subtitle={farm?.name??t.scope}/>
  {dairy&&<FilterChips value={mode} onChange={value=>selectMode(value)} options={[
    {value:'summary',label:dairyCopy.summary},...(writer?[{value:'launch' as const,label:dairyCopy.launch}]:[]),
    {value:'browse',label:dairyCopy.browse},
  ]}/>}
  {launching&&<View style={agendaStyles.card}>
    <SectionLabel title={dairyCopy.launch}/>
    <Text style={agendaStyles.muted}>{dairyCopy.pickHint}</Text>
  </View>}
  {summary&&<DairyOverview farm={farmId}/>}
  {summary&&state.status==='signedIn'&&canReadInventory(state.session.user)&&<DairyStockAlerts/>}
  {summary&&<>
    <SectionLabel title={agendaMessages[language].title}/>
    {agenda.isPending?<SkeletonList rows={2}/>:agenda.isError?<ErrorState message={w.error} language={language} onRetry={()=>{
      if(visibleAgendaPages.overdue!==1||visibleAgendaPages.next_45_days!==1)setAgendaPages({farm:farmId,overdue:1,next_45_days:1});
      else void refreshAgenda();
    }}/>:agenda.data?.map((page,index)=>{
      const period=index===0?'overdue':'next_45_days';
      const navigate=(change:number)=>setAgendaPages({...visibleAgendaPages,[period]:visibleAgendaPages[period]+change});
      const label=index===0
        ? language==='en'?'Overdue':language==='es'?'Atrasados':'Atrasados'
        : language==='en'?'Next 45 days':language==='es'?'Próximos 45 días':'Próximos 45 dias';
      return <View key={label}>
        <SectionLabel title={`${label} (${n(page.count)})`}/>
        {!page.results.length?<EmptyState title={agendaMessages[language].empty}/>:<ActionGroup>
          {page.results.map(event=><ActionRow key={event.id}
            label={`${event.title} · ${date(event.date)} · ${event.farm_name}`} icon={<DairyIcon name="clipboard" size={20}/>}
            onPress={()=>event.protocol_run?router.push({pathname:'/cattle/[production]/protocol-detail',
              params:{production,kind:'protocol-runs',id:event.protocol_run,farm:event.farm}}):
              router.push({pathname:'/cattle/[production]/reproduction-detail',params:{production,id:event.animal,farm:event.farm}})}/>)}
        </ActionGroup>}
        <View style={agendaStyles.row}>
          {page.previous&&<AgendaButton label={agendaMessages[language].previous} onPress={()=>navigate(-1)}/>}
          {page.next&&<AgendaButton label={agendaMessages[language].next} onPress={()=>navigate(1)}/>}
        </View>
      </View>;
    })}
  </>}
  {summary&&<ActionGroup><ActionRow label={agendaMessages[language].title} icon={<DairyIcon name="clipboard" size={20}/>} onPress={()=>router.push('/agenda')}/><ActionRow label={protocolMessages[language].title} icon={<DairyIcon name="reproduction" size={20}/>} onPress={()=>router.push({pathname:'/cattle/[production]/protocols',params:{production,...(farmId?{farm:farmId}:{})}})}/></ActionGroup>}
  {summary&&first&&<Text style={{color:colors.textSoft}}>{language==='en'?'Pregnant cows and heifers':language==='es'?'Vacas y novillas gestantes':'Vacas e novilhas gestantes'}: {first.summary.cows+first.summary.heifers&&first.summary.dairy_eligible_pregnant!==undefined?`${new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(first.summary.dairy_eligible_pregnant/(first.summary.cows+first.summary.heifers)*100)}%`:'—'} ({first.summary.dairy_eligible_pregnant??'—'} / {first.summary.cows+first.summary.heifers})</Text>}
  {summary&&first&&<><SectionLabel title={language==='en'?'Reproductive progress':language==='es'?'Evolución reproductiva':'Andamento reprodutivo'}/><KpiStrip items={[{key:'covered',label:t.groups.covered??'covered',value:n(first.summary.covered),selected:group==='covered',onPress:()=>selectMode('browse','covered')},{key:'pregnant',label:t.groups.pregnant??'pregnant',value:n(first.summary.pregnant),selected:group==='pregnant',onPress:()=>selectMode('browse','pregnant')}]}/></>}
  {summary&&first&&<>
    <SectionLabel title={language==='en'?'Dairy segment composition':language==='es'?'Composición del segmento lechero':'Composição do segmento leiteiro'}/>
    <MetricGrid items={composition.map(({label,value})=>({
      label,value:value===undefined?'—':compositionTotal
        ? `${n(value)} (${new Intl.NumberFormat(language,{style:'percent',maximumFractionDigits:1}).format(value/compositionTotal)})`
        : n(value),
    }))}/>
  </>}
  {!dairy&&first&&<KpiStrip items={[{key:'f',label:t.females,value:n(first.summary.females),selected:group==='all',onPress:()=>selectGroup('all')},...first.groups.slice(0,2).map(value=>({key:value,label:t.groups[value]??value,value:n(first.summary[value]),selected:group===value,onPress:()=>selectGroup(group===value?'all':value)}))]}/>}
  {launching&&<>
    <SectionLabel title={dairyCopy.pickAnimal}/>
    <AgendaButton label={dairyCopy.selectAnimals} disabled={busy||!!review} onPress={()=>setAnimalPicker(true)}/>
  </>}
  {!summary&&!launching&&<SearchBar value={search} onChange={setSearch} placeholder={t.search} language={language}/>}
  {groupEnabled&&(selection.length>0||!!message)&&<View style={agendaStyles.card}
    onLayout={event=>launchScroll.setProceduresTop(event.nativeEvent.layout.y)}>
    {selection.length>0&&<><Text style={agendaStyles.body}>{selection.map(animal=>animal.identifier).join(', ')}</Text>
    <SectionLabel title={dairyCopy.chooseProcedure}/>
    {selection.length===1&&firstSelected&&<AgendaButton variant="primary" label={dairyCopy.showProcedures} onPress={()=>openAnimal(firstSelected)}/>}
    {!sameFarm?<Text style={agendaStyles.muted}>{dairyCopy.sameFarm}</Text>:selection.length>=2&&<>
      {mixed&&<Text style={agendaStyles.muted}>{dairyCopy.mixed}</Text>}
      {common.length>0
        ? <View style={agendaStyles.row}>{common.map(value=>
          <AgendaButton key={value} label={groupLabel(value)} selected={groupMode===value} disabled={busy} onPress={()=>selectProcedure(value)}/>)}</View>
        : <Text style={agendaStyles.muted}>{dairyCopy.noCommon}</Text>}
    </>}
    {groupMode&&selection.length>=2&&<View key={groupMode} style={{gap:8}} onLayout={event=>launchScroll.setFormTop(event.nativeEvent.layout.y)}>
      <SectionLabel title={groupLabel(groupMode)}/>
      {review?<Text style={agendaStyles.body}>{date(day)} · {groupMode==='diagnosis'&&result?diagnosis[result]:groupMode==='dry_off'?groupNotes:
        groupMode==='birth'?selection.map(animal=>`${animal.identifier}: ${births[animal.id]?.outcome==='alive'?births[animal.id]?.identifier:calvingCopy.stillborn}`).join(' · '):
        `${methodLabel(method)} · ${semenLot?`${semenLot.label} × ${semenQuantity} / animal`:sireInfo}`}</Text>:<>
        <TextInput style={agendaStyles.input} accessibilityLabel={diagnosis.date} placeholder="AAAA-MM-DD"
          value={day} onChangeText={setDraftDate} editable={!busy} maxLength={10}/>
        {groupMode==='diagnosis'?<View style={agendaStyles.row}>{(['positive','negative'] as const).map(value=>
          <AgendaButton key={value} label={diagnosis[value]} selected={result===value} disabled={busy} onPress={()=>setResult(value)}/>)}</View>:
          groupMode==='dry_off'?<TextInput style={agendaStyles.input} accessibilityLabel={c.notes} placeholder={c.notes}
            value={groupNotes} onChangeText={setGroupNotes} editable={!busy} maxLength={2000} multiline/>:
          groupMode==='birth'?selection.map(animal=>{
            const birth=births[animal.id];
            return <View key={animal.id} style={agendaStyles.card}>
              <Text style={agendaStyles.label}>{animal.identifier}</Text>
              <View style={agendaStyles.row}>{(['alive','stillborn'] as const).map(outcome=>
                <AgendaButton key={outcome} label={calvingCopy[outcome]} selected={birth?.outcome===outcome} disabled={busy}
                  onPress={()=>setBirths({...births,[animal.id]:{outcome,identifier:'',gender:null}})}/>)}</View>
              {birth?.outcome==='alive'&&<>
                <TextInput style={agendaStyles.input} accessibilityLabel={c.identifier} placeholder={c.identifier}
                  value={birth.identifier} onChangeText={identifier=>setBirths({...births,[animal.id]:{...birth,identifier}})} maxLength={50} editable={!busy}/>
                <View style={agendaStyles.row}>{(['F','M'] as const).map(gender=>
                  <AgendaButton key={gender} label={c[gender]} selected={birth.gender===gender} disabled={busy}
                    onPress={()=>setBirths({...births,[animal.id]:{...birth,gender}})}/>)}</View>
              </>}
            </View>;
          }):<>
            <View style={agendaStyles.row}>{(['ai','iatf','natural'] as const).map(value=>
              <AgendaButton key={value} label={methodLabel(value)}
                selected={method===value} disabled={busy} onPress={()=>{setMethod(value);setSireInfo('');setUseStock(false);setSemenLot(null);}}/>)}</View>
            {method!=='natural'&&state.status==='signedIn'&&canReadInventory(state.session.user)&&<>
              <Text style={agendaStyles.label}>{dairyCopy.semenSource}</Text>
              <View style={agendaStyles.row}>
                <AgendaButton label={dairyCopy.externalSemen} selected={!useStock} disabled={busy}
                  onPress={()=>{setUseStock(false);setSemenLot(null);}}/>
                <AgendaButton label={dairyCopy.stockSemen} selected={useStock} disabled={busy}
                  onPress={()=>{setUseStock(true);setSireInfo('');}}/>
              </View>
              {useStock&&<AgendaButton label={semenLot?.label??semenLabel}
                disabled={busy||!z.iso.date().safeParse(day).success||day>today} onPress={()=>setSemenPicker(true)}/>}
            </>}
            {useStock?semenLot&&<TextInput style={agendaStyles.input}
              accessibilityLabel={language==='en'?'Quantity per animal':language==='es'?'Cantidad por animal':'Quantidade por animal'}
              value={semenQuantity} onChangeText={setSemenQuantity} keyboardType="decimal-pad" editable={!busy} maxLength={11}/>:<>
              <Text style={agendaStyles.label}>{method==='natural'?(language==='en'?'Bull ear tag':language==='es'?'Identificación del toro':'Brinco do touro'):matingMessages[language].origin}</Text>
              <TextInput style={agendaStyles.input} accessibilityLabel={method==='natural'?c.identifier:matingMessages[language].origin}
                value={sireInfo} onChangeText={setSireInfo} editable={!busy} maxLength={100}/>
            </>}
          </>}
      </>}
      <AgendaButton variant="primary" label={review?diagnosis.confirm:diagnosis.review} busy={busy} disabled={busy||!ready} onPress={()=>void saveGroup()}/>
    </View>}
    <AgendaButton label={diagnosis.edit} disabled={busy} onPress={resetSelection}/></>}
    {!!message&&<Text accessibilityRole="alert" style={agendaStyles.body}>{message}</Text>}
    {semenPicker&&<SemenPicker date={day} onClose={()=>setSemenPicker(false)}
      onSelect={lot=>{setSemenLot(lot);setSemenQuantity('1');setSireInfo('');setSemenPicker(false);}}/>}
  </View>}
  {!summary&&!launching&&phaseOptions&&<FilterChips value={group} onChange={selectGroup} options={phaseOptions}/>}
  {dairy&&mode==='browse'&&<AgendaButton label={dairyCopy.pending} selected={pending} onPress={()=>setPending(!pending)}/>}
  {dairy&&mode==='browse'&&<DairyPhaseKpis group={group} farm={farmId}/>}
 </View>;
 const showList=!summary&&!launching;
 const closeAnimalPicker=()=>{
   if(selection.length)launchScroll.setTarget('procedures');
   setAnimalPicker(false);setSearch('');
 };
 return <WorkspaceShell active={production} title={t.title}>{!allowed?<View style={ms.list}><EmptyState title={w.noAccess}/></View>:<><FlatList<ReproductionAnimal> ref={listRef} contentContainerStyle={ms.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" data={!showList||list.isError?[]:list.rows} keyExtractor={row=>row.id} ListHeaderComponent={header}
  refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={()=>void list.refresh()} tintColor={colors.primary} colors={[colors.primary]}/>} onEndReached={showList?list.loadMore:undefined} onEndReachedThreshold={0.4}
  renderItem={({item})=><ListRow meta={item.farm_name} title={dairy&&item.name?`${item.identifier} · ${item.name}`:item.identifier} subtitle={[cattleLabel(c,item.category),item.situation?dairyCopy.situation[item.situation]:null,stepText(item.next_step,first?.today??'',language,value=>date(value)),!item.next_step&&item.expected_birth_date?`${t.birth}: ${date(item.expected_birth_date)}`:null].filter(Boolean).join(' · ')} status={{label:cattleLabel(c,item.reproductive_status),tone:reproTone(item.reproductive_status)}} leading={<IconTile tone={reproTone(item.reproductive_status)}><DairyIcon name="reproduction" size={20} color={colors.textSoft}/></IconTile>} accessibilityLabel={`${t.detail}: ${item.identifier}`} onPress={()=>openAnimal(item)}/>}
  ListEmptyComponent={!showList?undefined:list.isPending?<SkeletonList/>:list.isError?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:<EmptyState title={t.empty}/>}
  ListFooterComponent={showList&&list.rows.length?<ListFooter loading={list.isFetchingNextPage} end={!list.hasNextPage} language={language}/>:undefined}/>
  {launching&&animalPicker&&<PickerModal<ReproductionAnimal> title={dairyCopy.selectAnimals} language={language}
    onClose={closeAnimalPicker} search={search} onSearch={setSearch} searchPlaceholder={dairyCopy.animalSearch}
    list={list} keyExtractor={animal=>animal.id} emptyLabel={t.empty} errorLabel={w.error}
    header={<>
      <AgendaButton label={selection.length?`${dairyCopy.finishSelection} (${n(selection.length)})`:dairyCopy.finishSelection}
        onPress={closeAnimalPicker}/>
      {phaseOptions&&<FilterChips value={group} onChange={selectGroup} options={phaseOptions}/>}
    </>}
    renderItem={animal=>{
      const checked=selection.some(item=>item.id===animal.id);
      const name=animal.name?`${animal.identifier} · ${animal.name}`:animal.identifier;
      return <ListRow title={name} meta={animal.farm_name}
        subtitle={animal.situation?dairyCopy.situation[animal.situation]:cattleLabel(c,animal.reproductive_status)}
        accessibilityLabel={`${name} · ${animal.farm_name}`} selected={checked} disabled={!checked&&selection.length>=20}
        leading={<Text style={agendaStyles.badge} aria-hidden>{checked?'☑':'☐'}</Text>} onPress={()=>toggleAnimal(animal)}/>;
    }}/>}
 </>}</WorkspaceShell>;
}
export function ReproductionDetailScreen(){
 const params=useLocalSearchParams(),route=z.object({production:productionSchema,id:z.uuid(),farm:z.uuid().optional(),launch:z.literal('1').optional()}).safeParse(params);
 const {state,controller,language}=useAuth(),router=useRouter(),t=reproductionMessages[language],c=cattleMessages[language],w=workspaceMessages[language];const allowed=route.success&&state.status==='signedIn'&&canReadCattle(state.session.user);
 const q=useQuery({queryKey:['cattle-reproduction-detail',params.production,params.id,params.farm],enabled:allowed,queryFn:({signal})=>{if(!route.success)throw Error('route');return controller.reproductionAnimal(route.data.id,{production:route.data.production,farm:route.data.farm,group:'all',page:1,search:''},signal);}});const {refetch}=q;useReproductionRefresh(allowed,refetch);
 const back=()=>router.canGoBack()?router.back():route.success?router.replace({pathname:'/cattle/[production]/reproduction',params:{production:route.data.production,...(route.data.farm?{farm:route.data.farm}:{})}}):router.replace('/');
 const date=(v:string|null)=>v?new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${v}T12:00:00Z`)):t.noDate;
 const writer=state.status==='signedIn'&&canCreateCattle(state.session.user);
 const d=q.data;
 const primary=!d||!route.success||!writer||d.gender!=='F'?null:d.reproductive_status==='gestante'?{label:birthMessages[language].title,path:'/cattle/[production]/birth' as const}:d.reproductive_status==='coberta'?{label:diagnosisMessages[language].title,path:'/cattle/[production]/diagnosis' as const}:{label:matingMessages[language].title,path:'/cattle/[production]/mating' as const};
 return <WorkspaceShell active={route.success?route.data.production:'beef'} title={t.detail} onBack={back}><ScrollView contentContainerStyle={ms.list}>{!allowed?<EmptyState title={w.noAccess}/>:q.isPending?<SkeletonList rows={3}/>:q.isError||!d?<ErrorState message={t.unavailable} language={language} onRetry={()=>void refetch()}/>:<>
  <DetailHeader meta={`${d.farm_name} · ${cattleLabel(c,d.category)} · ${cattleLabel(c,d.gender)}`} title={d.identifier} leading={<IconTile tone={reproTone(d.reproductive_status)}><DairyIcon name="reproduction" size={22} color={colors.textSoft}/></IconTile>} status={[{label:cattleLabel(c,d.reproductive_status),tone:reproTone(d.reproductive_status)},{label:d.is_lactating?t.lactating:t.notLactating,tone:d.is_lactating?'info':'neutral'}]}>
   <MetricGrid items={[{label:t.mating,value:date(d.last_mating_date)},{label:t.pregnancy,value:date(d.pregnancy_start_date)},{label:t.birth,value:date(d.expected_birth_date)}]}/>
   <Text style={{fontSize:12,lineHeight:17,color:colors.muted}}>{t.estimate}</Text>
  </DetailHeader>
  {route.success&&route.data.production==='dairy'&&<DairyRecordPanel key={d.id} id={d.id} farm={d.farm} guided={route.data.launch==='1'} onChanged={()=>{void refetch();}}/>}
  {primary&&route.success&&route.data.production!=='dairy'&&<AgendaButton variant="primary" label={primary.label} onPress={()=>router.push({pathname:primary.path,params:{production:route.data.production,id:d.id,farm:d.farm}})}/>}
  {!!d.notes&&<InfoList rows={[[cattleMessages[language].notes,d.notes]]}/>}
  {route.success&&<><SectionLabel title={mobileUiMessages[language].actions}/><ActionGroup><ActionRow label={t.animal} icon={<DairyIcon name="cow" size={20}/>} onPress={()=>router.push({pathname:'/cattle/[production]/[id]',params:{production:route.data.production,kind:'animals',id:d.id,farm:d.farm}})}/></ActionGroup>
  <AnimalHistory id={d.id} production={route.data.production} farm={d.farm}/></>}
 </>}</ScrollView></WorkspaceShell>;
}

function DairyStockAlerts(){
 const {controller,language}=useAuth();
 const w=workspaceMessages[language];
 const title=language==='en'?'Low-stock alerts':language==='es'?'Alertas de existencias':'Alertas de estoque';
 const q=useQuery({queryKey:['dairy-reproduction-stock-alerts'],queryFn:({signal})=>controller.dairyReproductionStockAlerts(signal)});
 const {refetch}=q;
 useFocusEffect(useCallback(()=>{void refetch();},[refetch]));
 const number=new Intl.NumberFormat(language,{maximumFractionDigits:2});
 return <View style={agendaStyles.card}>
   <SectionLabel title={q.data?`${title} (${number.format(q.data.count)})`:title}/>
   {q.isPending?<SkeletonList rows={2}/>:q.isError?<ErrorState message={w.error} language={language} onRetry={()=>void refetch()}/>:
     q.data.results.length?<InfoList rows={q.data.results.map(item=>[
       item.nome,`${number.format(item.estoque_atual)} / ${number.format(item.estoque_minimo)} ${item.unidade_display}`,
     ])}/>:<EmptyState title={reproductionMessages[language].empty}/>}
 </View>;
}

export function ReproductionHistoryScreen(){const params=useLocalSearchParams(),route=z.object({production:productionSchema,id:z.uuid(),farm:z.uuid()}).safeParse(params);const {state,language}=useAuth(),router=useRouter(),w=workspaceMessages[language],t=diagnosisMessages[language];const allowed=route.success&&state.status==='signedIn'&&canReadCattle(state.session.user);return <AgendaShell title={t.check} backLabel={w.back} onBack={()=>router.canGoBack()?router.back():router.replace('/')}><ScrollView contentContainerStyle={ms.list}>{allowed?<AnimalHistory id={route.data.id} production={route.data.production} farm={route.data.farm} reconcile/>:<EmptyState title={w.noAccess}/>}</ScrollView></AgendaShell>;}
