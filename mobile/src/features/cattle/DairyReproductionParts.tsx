import {Fragment,useCallback,useRef,useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles as agendaStyles} from '../agenda/ui';
import {calendarDay} from '../agenda/contracts';
import {ActionGroup,ActionRow,EmptyState,ErrorState,InfoList,MetricGrid,SectionLabel,SkeletonList} from '../../components/mobile';
import {colors} from '../../theme/tokens';
import {DairyVaccinationForm} from './DairyVaccinationForm';
import {DairyProtocolStageForm} from './DairyProtocolStageForm';
import {DairyIcon} from './DairyIcon';
import {canCreateCattle} from './contracts';
import {addDays,cullReasons,dairyIndexKeys,dairyBreedingExamResults,dairyProtocolStageSchema,type DairyProtocolStage,type DairyBreedingExamResult,type DairyAction,type DairyPhase,type DairyStep,type MedicationLot} from './dairyReproductionContracts';
import {dairyReproductionMessages,fill} from './dairyReproductionMessages';
import type {ReproductionQuery} from './reproductionContracts';

const groupPhase:Partial<Record<ReproductionQuery['group'],DairyPhase>>={heifers:'heifers',cows:'cows',covered:'covered',pregnant:'pregnant',lactating:'lactating',dry:'dry',calves:'calves'};
const kpiUnits:Record<string,'days'|'kg'|'liters'>={avg_weight_kg:'kg',avg_gestation_days:'days',avg_dim:'days',milk_today_liters:'liters',milk_today_avg:'liters',avg_days_dry:'days',avg_age_days:'days'};

function useFormat(){
  const {language}=useAuth();
  const n=(value:number|string|null|undefined,digits=1)=>value===null||value===undefined||value===''?'—':new Intl.NumberFormat(language,{maximumFractionDigits:digits}).format(Number(value));
  const date=(value:string|null|undefined)=>value?new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`)):'—';
  return {n,date,language};
}

export function stepText(step:DairyStep|undefined,today:string,language:keyof typeof dairyReproductionMessages,date:(value:string)=>string){
  if(!step)return null;
  const t=dairyReproductionMessages[language];
  const label=step.kind==='protocol_step'&&step.title?`${t.step[step.kind]}: ${step.title}`:t.step[step.kind];
  return `${step.date===today?t.today:date(step.date)} · ${label}`;
}

/** Resumo: cards, overdue alerts, upcoming procedures and the 12-month results with goals (dairy animals only). */
export function DairyOverview({farm}:{farm?:string}){
  const {state,controller,language}=useAuth(),t=dairyReproductionMessages[language],{n,date}=useFormat();
  const q=useQuery({queryKey:['dairy-reproduction-summary',farm],queryFn:({signal})=>controller.dairyReproductionSummary(farm,signal)});
  const [editing,setEditing]=useState(false);
  const manager=state.status==='signedIn'&&['admin','manager'].includes(state.session.user.access.role);
  const {refetch}=q;
  useFocusEffect(useCallback(()=>{void refetch();},[refetch]));
  if(q.isPending)return <SkeletonList rows={2}/>;
  if(q.isError)return <ErrorState message={t.error} language={language} onRetry={()=>void refetch()}/>;
  const s=q.data,c=s.counts;
  return <View style={{gap:12}}>
    <Text style={{fontSize:13,lineHeight:18,color:colors.muted}}>{t.scope}</Text>
    <MetricGrid columns={2} items={[
      {label:t.pregnancyRate,value:s.pregnancy_rate===null?'—':`${n(s.pregnancy_rate)}%`},
      {label:t.lactating,value:n(c.lactating,0)},{label:t.dry,value:n(c.dry,0)},
      {label:t.pregnant,value:n(c.pregnant,0)},{label:t.ready,value:n(c.dairy_ready_to_breed,0)},
    ]}/>
    <SectionLabel title={t.alerts}/>
    {s.alerts.length?<InfoList rows={s.alerts.map(alert=>[`${t.step[alert.kind]} · ${fill(t.animals,{count:alert.count})}`,fill(t.late,{days:alert.days_late})])}/>:<EmptyState title={t.noAlerts}/>}
    <SectionLabel title={t.upcoming}/>
    {s.upcoming.length?<InfoList rows={s.upcoming.map(item=>[`${item.date===s.today?t.today:date(item.date)} · ${t.step[item.kind]}`,fill(t.animals,{count:item.count})])}/>:<EmptyState title={t.noUpcoming}/>}
    <SectionLabel title={t.results}/>
    {manager&&!editing&&<AgendaButton label={t.editGoals} onPress={()=>setEditing(true)}/>}
    {editing&&<GoalsForm onClose={()=>setEditing(false)} onSaved={()=>{setEditing(false);void refetch();}}/>}
    <MetricGrid columns={2} items={dairyIndexKeys.map(key=>{
      const item=s.indices[key],percent=['first_service_conception','heat_detection','pregnancy_loss'].includes(key),days=['days_open','calving_interval'].includes(key);
      const format=(value:string|null)=>value===null?'—':percent?`${n(value)}%`:days?fill(t.days,{value:n(value,0)}):n(value);
      return {label:`${t.index[key]} · ${t.status[item.status]} · ${fill(item.direction==='min'?t.goalMin:t.goalMax,{goal:format(item.goal)})}`,value:format(item.value),
        tone:item.status==='met'?'success':item.status==='near'?'warning':item.status==='off'?'danger':undefined};
    })}/>
  </View>;
}

/** Indicators of the selected phase (same numbers as the web herd tab). */
export function DairyPhaseKpis({group,farm}:{group:ReproductionQuery['group'];farm?:string}){
  const {controller,language}=useAuth(),t=dairyReproductionMessages[language],{n}=useFormat();
  const phase=groupPhase[group];
  const q=useQuery({queryKey:['dairy-phase-kpis',phase,farm],enabled:!!phase,queryFn:({signal})=>controller.dairyPhaseKpis(phase!,farm,signal)});
  if(!phase||!q.data)return null;
  return <View style={{gap:6}}><SectionLabel title={t.phaseIndicators}/><MetricGrid columns={2} items={Object.entries(q.data.kpis).map(([key,value])=>({
    label:t.kpi[key]??key,value:value===null?'—':kpiUnits[key]?fill(t[kpiUnits[key]],{value:n(value,kpiUnits[key]==='days'?0:1)}):n(value,0),
  }))}/></View>;
}

function GoalsForm({onClose,onSaved}:{onClose:()=>void;onSaved:()=>void}){
  const {controller,language}=useAuth(),t=dairyReproductionMessages[language];
  const q=useQuery({queryKey:['dairy-goals'],queryFn:({signal})=>controller.dairyGoals(signal)});
  const [values,setValues]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  if(q.isPending)return <SkeletonList rows={2}/>;
  if(q.isError)return <ErrorState message={t.error} language={language} onRetry={()=>void q.refetch()}/>;
  const current=(key:string)=>values[key]??q.data.find(goal=>goal.key===key)?.value??'';
  const valid=q.data.every(goal=>{const value=Number(current(goal.key).replace(',','.'));return Number.isFinite(value)&&value>=Number(goal.min)&&value<=Number(goal.max);});
  const save=async()=>{
    if(busy||!valid)return;setBusy(true);setMessage('');
    try{await controller.saveDairyGoals(Object.fromEntries(q.data.map(goal=>[goal.key,current(goal.key).replace(',','.')])));onSaved();}
    catch{setMessage(t.failed);}finally{setBusy(false);}
  };
  return <View style={agendaStyles.card}>
    <SectionLabel title={t.goals}/><Text style={agendaStyles.muted}>{t.goalsHint}</Text>
    {q.data.map(goal=><View key={goal.key} style={{gap:4}}>
      <Text style={agendaStyles.label}>{fill(t.goalField,{label:t.index[goal.key],value:goal.default,min:goal.min,max:goal.max})}</Text>
      <TextInput style={agendaStyles.input} accessibilityLabel={t.index[goal.key]} value={current(goal.key)} keyboardType="decimal-pad" maxLength={7} editable={!busy}
        onChangeText={value=>setValues({...values,[goal.key]:value})}/>
    </View>)}
    {!!message&&<Text accessibilityRole="alert" style={agendaStyles.error}>{message}</Text>}
    <AgendaButton variant="primary" label={t.confirm} busy={busy} disabled={busy||!valid} onPress={()=>void save()}/>
    <AgendaButton label={t.back} disabled={busy} onPress={onClose}/>
  </View>;
}

type Form='heat'|'cancel_heat'|'breeding_exam'|'dry_off'|'sale'|'cull'|'move_batch'|'vaccination'|'protocol_step'|null;
/** Ficha and guided actions of one dairy animal. Mating, diagnosis and calving open their own reviewed screens. */
export function DairyRecordPanel({id,farm,guided=false,onChanged}:{id:string;farm:string;guided?:boolean;onChanged:()=>void}){
  const {state,controller,language}=useAuth(),router=useRouter(),t=dairyReproductionMessages[language],{n,date}=useFormat();
  const q=useQuery({queryKey:['dairy-record',id],queryFn:({signal})=>controller.dairyRecord(id,signal)});
  const {refetch}=q;
  const [form,setForm]=useState<Form>(null);
  const [stageDraft,setStageDraft]=useState<DairyProtocolStage|null>(null);
  const [savingProcedure,setSavingProcedure]=useState(false);
  const writer=state.status==='signedIn'&&canCreateCattle(state.session.user);
  if(q.isPending)return <SkeletonList rows={3}/>;
  if(q.isError)return <ErrorState message={t.error} language={language} onRetry={()=>void refetch()}/>;
  const r=q.data,today=calendarDay();
  const stage=r.next_step?.kind==='protocol_step'?dairyProtocolStageSchema.safeParse(r.next_step).data:undefined;
  const done=(kind?:Form)=>{setForm(null);if(kind==='sale'||kind==='cull'){if(router.canGoBack())router.back();else router.replace({pathname:'/cattle/[production]/reproduction',params:{production:'dairy',farm}});return;}void refetch();onChanged();};
  const go=(action:DairyAction)=>{
    if(savingProcedure||action===form)return;
    setForm(null);
    const params={production:'dairy' as const,id:r.id,farm:r.farm};
    if(action==='mating')router.push({pathname:'/cattle/[production]/mating',params});
    else if(action==='diagnosis')router.push({pathname:'/cattle/[production]/diagnosis',params});
    else if(action==='birth')router.push({pathname:'/cattle/[production]/birth',params});
    else if(action==='protocol_step'){if(stage){setStageDraft(stage);setForm(action);}}
    else if(action==='start_protocol')router.push({pathname:'/cattle/[production]/protocol-start',params:{production:'dairy',farm:r.farm,fromReproduction:'1'}});
    else if(action==='heat'||action==='cancel_heat'||action==='breeding_exam'||action==='dry_off'||action==='sale'||action==='cull'||action==='move_batch'||action==='vaccination')setForm(action);
    else router.push({pathname:'/cattle/[production]/[id]',params:{production:'dairy',kind:'animals',id:r.id,farm:r.farm}});
  };
  const reproductive=r.actions.items.filter(item=>!['health','weighing','death'].includes(item));
  return <View style={{gap:12}}>
    <InfoList rows={[
      [t.situationLabel,t.situation[r.situation]],
      [t.last,r.last_procedure?`${r.last_procedure.title} · ${date(r.last_procedure.date)}`:'—'],
      [t.next,stepText(r.next_step,today,language,date)??'—'],
    ]}/>
    {writer&&reproductive.length>0&&<><SectionLabel title={guided?t.chooseProcedure:t.record}/><ActionGroup>{reproductive.map(action=><Fragment key={action}>
      <ActionRow label={action==='protocol_step'&&stage?stage.title:action===r.actions.primary?`${t.action[action]} · ${t.nextBadge}`:t.action[action]} tone={action===r.actions.primary?'brand':'neutral'}
        description={stage&&(action==='protocol_step'||(action==='mating'&&r.next_step?.is_insemination))?fill(t.stage.scheduled,{date:date(stage.date)}):undefined}
        icon={<DairyIcon name="reproduction" size={20}/>} disabled={savingProcedure||(action==='protocol_step'&&!stage)} onPress={()=>go(action)}/>
      {action==='protocol_step'&&form==='protocol_step'&&stageDraft&&<DairyProtocolStageForm animal={r.id} farm={r.farm} stage={stageDraft}
        onClose={()=>setForm(null)} onSaved={()=>done()} onBusyChange={setSavingProcedure}/>}
    </Fragment>)}</ActionGroup></>}
    {form==='vaccination'?<DairyVaccinationForm animal={r.id} farm={r.farm}
      onClose={()=>setForm(null)} onSaved={()=>done()} onBusyChange={setSavingProcedure}/>
      :form&&form!=='protocol_step'&&<DairyForm key={form} kind={form} animal={r.id} farm={farm} batch={r.batch} onClose={()=>setForm(null)} onDone={done} onBusyChange={setSavingProcedure}/>}
    <MetricGrid columns={2} items={[
      {label:t.weight,value:r.weights.current?fill(t.kg,{value:n(r.weights.current)}):'—'},{label:t.lactations,value:n(r.lactation_number,0)},
      {label:t.births,value:n(r.births,0)},{label:t.calves,value:n(r.calves,0)},
      {label:t.dim,value:r.dim===null?'—':fill(t.days,{value:r.dim})},{label:t.gestation,value:r.gestation_days===null?'—':fill(t.days,{value:r.gestation_days})},
    ]}/>
    <InfoList rows={[
      [t.lastMating,date(r.reproduction.last_mating_date)],[t.sire,r.reproduction.sire_or_semen||'—'],[t.dryOffDue,date(r.reproduction.expected_dry_off_date)],
      [t.losses,n(r.reproduction.losses,0)],[t.heats,n(r.reproduction.heats,0)],[t.protocols,n(r.reproduction.protocols,0)],
      [t.breed,r.breed_name||'—'],[t.age,n(r.age_days,0)],[t.origin,r.origin==='born'?t.born:t.purchased],
    ]}/>
    <SectionLabel title={t.health}/>
    {r.health.length?<InfoList rows={r.health.map(item=>[item.title,date(item.date)])}/>:<EmptyState title={t.noHealth}/>}
  </View>;
}

function DairyForm({kind,animal,farm,batch,onClose,onDone,onBusyChange}:{kind:Exclude<Form,'vaccination'|'protocol_step'|null>;animal:string;farm:string;batch:string|null;onClose:()=>void;onDone:(kind:Exclude<Form,null>)=>void;onBusyChange:(busy:boolean)=>void}){
  const {controller,language}=useAuth(),t=dairyReproductionMessages[language];
  const client=useQueryClient();
  const [buyer,setBuyer]=useState(''),[amount,setAmount]=useState(''),[weight,setWeight]=useState(''),[price,setPrice]=useState(''),[due,setDue]=useState('');
  const [reason,setReason]=useState<typeof cullReasons[number]>('low_production'),[destination,setDestination]=useState<string|null>(null),[moveReason,setMoveReason]=useState('');
  const batches=useQuery({queryKey:['dairy-batches',farm],enabled:kind==='move_batch',queryFn:({signal})=>controller.dairyBatches(farm,signal)});
  const source=batches.data?.find(item=>item.id===batch);
  const targets=(batches.data??[]).filter(item=>source&&item.id!==source.id&&item.category===source.category&&item.gender===source.gender&&item.cattle_purpose===source.cattle_purpose);
  const money=(value:string)=>value.replace(',','.');
  const [day,setDay]=useState(calendarDay),[notes,setNotes]=useState(''),[exam,setExam]=useState<DairyBreedingExamResult>(),[examCost,setExamCost]=useState(''),[review,setReview]=useState(false);
  const [lot,setLot]=useState<MedicationLot|null>(null),[quantity,setQuantity]=useState(''),[milk,setMilk]=useState(''),[picking,setPicking]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const lock=useRef(false);
  const lots=useQuery({queryKey:['dairy-medication-lots'],enabled:kind==='dry_off'&&picking,queryFn:({signal})=>controller.dairyMedicationLots(signal)});
  const title=kind==='heat'?t.heatTitle:kind==='cancel_heat'?t.cancelHeatTitle:kind==='breeding_exam'?t.examTitle:kind==='dry_off'?t.dryOffTitle:t.action[kind];
  const hint=kind==='heat'?t.heatHint:kind==='cancel_heat'?t.cancelHeatHint:kind==='dry_off'?t.dryOffHint:kind==='sale'?t.saleHint:kind==='cull'?t.cullHint:kind==='move_batch'?t.moveHint:null;
  const examLabels={wait:t.examWait,release_iatf:t.examIatf,release_insemination:t.examInsemination};
  const validDay=z.iso.date().safeParse(day).success&&day<=calendarDay();
  const decimal=/^\d{1,10}([.,]\d{1,2})?$/;
  const ready=kind==='cancel_heat'?true:kind==='move_batch'?!!destination&&!!moveReason.trim():validDay&&(
    kind==='breeding_exam'?!!exam&&(!examCost||/^\d{1,8}([.,]\d{1,2})?$/.test(examCost)):
    kind==='sale'?!!buyer.trim()&&(decimal.test(amount)||decimal.test(weight)&&decimal.test(price))&&(!due||z.iso.date().safeParse(due).success&&due>=day):
    kind!=='dry_off'||!!notes.trim()&&(!lot||/^\d{1,8}([.,]\d{1,2})?$/.test(quantity)));
  const save=async()=>{
    if(lock.current||!ready)return;
    lock.current=true;setBusy(true);onBusyChange(true);setMessage('');
    try{
      if(kind==='heat')await controller.dairyCommand(animal,farm,'record-heat',{date:day,notes:notes.trim()});
      else if(kind==='cancel_heat')await controller.dairyCommand(animal,farm,'cancel-heat',{});
      else if(kind==='breeding_exam'&&exam)await controller.dairyCommand(animal,farm,'breeding-exam',{date:day,result:exam,notes:notes.trim(),...(examCost?{cost_per_animal:money(examCost)}:{})});
      else if(kind==='sale')await controller.dairyExit(animal,farm,{kind:'sale',values:{date:day,buyer:buyer.trim(),amount:amount?money(amount):null,
        weight_kg:weight?money(weight):null,price_per_kg:price?money(price):null,due_date:due||null,notes:notes.trim()}});
      else if(kind==='cull')await controller.dairyExit(animal,farm,{kind:'cull',values:{date:day,reason,notes:notes.trim()}});
      else if(kind==='move_batch'&&destination)await controller.dairyExit(animal,farm,{kind:'move',values:{destination,reason:moveReason.trim()}});
      else{
        const until=milk||(lot?.withdrawal_days?addDays(day,lot.withdrawal_days):null);
        await controller.dairyDryOff(animal,farm,{date:day,notes:notes.trim(),inventory_lot:lot?.id??null,inventory_quantity:lot?quantity.replace(',','.'):null,
          milk_withdrawal_until:lot?until:null,meat_withdrawal_until:lot&&lot.withdrawal_days?addDays(day,lot.withdrawal_days):null});
      }
      if(kind==='sale'||kind==='cull'||kind==='move_batch')void client.invalidateQueries({queryKey:['cattle-reproduction']});
      onDone(kind);
    }catch{setMessage(t.failed);setReview(false);}finally{lock.current=false;setBusy(false);onBusyChange(false);}
  };
  return <View style={agendaStyles.card}>
    <SectionLabel title={title}/>
    {hint&&<Text style={agendaStyles.muted}>{hint}</Text>}
    {review?<Text style={agendaStyles.body}>{[kind!=='cancel_heat'&&kind!=='move_batch'&&day,kind==='breeding_exam'&&exam&&examLabels[exam],kind==='breeding_exam'&&examCost?`${t.examCost}: ${examCost}`:null,lot?`${lot.label} × ${quantity}`:null,
      kind==='sale'?[buyer.trim(),amount?`${t.amount}: ${amount}`:`${weight} kg × ${price}`].join(' · '):null,kind==='cull'?(t.cull[reason]??reason):null,
      kind==='move_batch'?[targets.find(item=>item.id===destination)?.batch_code,moveReason.trim()].join(' · '):null,notes.trim()||null].filter(Boolean).join(' · ')||title}</Text>:<>
      {kind==='sale'&&<>
        {([[t.buyer,buyer,setBuyer,'default'],[t.amount,amount,setAmount,'decimal-pad'],[t.saleWeight,weight,setWeight,'decimal-pad'],[t.pricePerKg,price,setPrice,'decimal-pad'],[t.dueDate,due,setDue,'default']] as const).map(([label,value,set,keyboard])=>
          <View key={label} style={{gap:4}}><Text style={agendaStyles.label}>{label}</Text><TextInput style={agendaStyles.input} accessibilityLabel={label} value={value} onChangeText={set} keyboardType={keyboard} maxLength={200} editable={!busy}/></View>)}
      </>}
      {kind==='cull'&&<><Text style={agendaStyles.label}>{t.cullReason}</Text><View style={agendaStyles.row}>{cullReasons.map(value=>
        <AgendaButton key={value} label={t.cull[value]??value} selected={reason===value} onPress={()=>setReason(value)}/>)}</View></>}
      {kind==='move_batch'&&(batches.isPending?<SkeletonList rows={2}/>:batches.isError?<ErrorState message={t.error} language={language} onRetry={()=>void batches.refetch()}/>:
        targets.length?<><Text style={agendaStyles.label}>{t.destination}</Text><ActionGroup>{targets.map(item=><ActionRow key={item.id} label={`${item.batch_code} · ${item.quantity}`}
          tone={destination===item.id?'brand':'neutral'} onPress={()=>setDestination(item.id)}/>)}</ActionGroup>
          <Text style={agendaStyles.label}>{t.reason}</Text><TextInput style={agendaStyles.input} accessibilityLabel={t.reason} value={moveReason} onChangeText={setMoveReason} maxLength={300} editable={!busy}/></>
        :<EmptyState title={t.noDestination}/>)}
      {kind!=='cancel_heat'&&kind!=='move_batch'&&<><Text style={agendaStyles.label}>{t.date}</Text><TextInput style={agendaStyles.input} accessibilityLabel={t.date} value={day} onChangeText={setDay} maxLength={10} editable={!busy}/></>}
      {kind==='breeding_exam'&&<>
        <Text style={agendaStyles.label}>{t.examCost}</Text>
        <TextInput style={agendaStyles.input} accessibilityLabel={t.examCost} value={examCost} onChangeText={setExamCost}
          keyboardType="decimal-pad" maxLength={11} editable={!busy}/>
        <View style={agendaStyles.row}>{dairyBreedingExamResults.map(value=><AgendaButton key={value} label={examLabels[value]}
          disabled={busy} selected={exam===value} onPress={()=>setExam(value)}/>)}</View>
      </>}
      {kind==='dry_off'&&<>
        {lot?<><Text style={agendaStyles.body}>{lot.label}</Text>
          <Text style={agendaStyles.label}>{t.quantity} ({lot.unit})</Text><TextInput style={agendaStyles.input} accessibilityLabel={t.quantity} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" maxLength={11}/>
          <Text style={agendaStyles.label}>{t.milkWithdrawal}</Text><TextInput style={agendaStyles.input} accessibilityLabel={t.milkWithdrawal} value={milk||(lot.withdrawal_days&&validDay?addDays(day,lot.withdrawal_days):'')} onChangeText={setMilk} maxLength={10}/>
          <AgendaButton label={t.noMedication} onPress={()=>{setLot(null);setQuantity('');setMilk('');}}/></>
          :<AgendaButton label={t.medication} onPress={()=>setPicking(!picking)}/>}
        {picking&&!lot&&(lots.isPending?<SkeletonList rows={2}/>:lots.isError?<ErrorState message={t.error} language={language} onRetry={()=>void lots.refetch()}/>:
          lots.data.length?<ActionGroup>{lots.data.map(item=><ActionRow key={item.id} label={item.label} onPress={()=>{setLot(item);setPicking(false);}}/>)}</ActionGroup>:<EmptyState title={t.noMedication}/>)}
      </>}
      {kind!=='cancel_heat'&&kind!=='move_batch'&&<><Text style={agendaStyles.label}>{t.notes}</Text><TextInput style={agendaStyles.input} accessibilityLabel={t.notes} value={notes} onChangeText={setNotes} multiline maxLength={2000} editable={!busy}/></>}
    </>}
    {!!message&&<Text accessibilityRole="alert" style={agendaStyles.error}>{message}</Text>}
    <AgendaButton variant="primary" label={review?t.confirm:t.review} busy={busy} disabled={busy||!ready} onPress={()=>{if(review)void save();else{setMessage('');setReview(true);}}}/>
    <AgendaButton label={t.back} disabled={busy} onPress={()=>review?setReview(false):onClose()}/>
  </View>;
}
