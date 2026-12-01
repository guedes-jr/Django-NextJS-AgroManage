import {useRef,useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {useQueryClient} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {calendarDay} from '../agenda/contracts';
import {AgendaButton,styles} from '../agenda/ui';
import {dairyProtocolStageInputSchema,type DairyProtocolStage} from './dairyReproductionContracts';
import {dairyReproductionMessages,fill} from './dairyReproductionMessages';

export function DairyProtocolStageForm({animal,farm,stage,onClose,onSaved,onBusyChange}:{
 animal:string;farm:string;stage:DairyProtocolStage;onClose:()=>void;onSaved:()=>void;onBusyChange:(busy:boolean)=>void;
}){
 const {controller,language}=useAuth(),client=useQueryClient(),t=dairyReproductionMessages[language];
 const today=calendarDay(),lock=useRef(false);
 const [outcome,setOutcome]=useState<'done'|'rescheduled'|null>(null);
 const [performed,setPerformed]=useState(today),[reschedule,setReschedule]=useState('');
 const [cost,setCost]=useState(''),[notes,setNotes]=useState(''),[message,setMessage]=useState(''),[saving,setSaving]=useState(false);
 const date=outcome==='done'?performed:reschedule;
 const command=dairyProtocolStageInputSchema.safeParse({step:stage.step,expected_date:stage.date,date,outcome,
   ...(outcome==='done'?(cost.trim()?{cost:cost.trim().replace(',','.')}:{}):{notes}),
 });
 const validDate=date>=stage.start_date&&(outcome==='done'?date<=today:date>=today);
 const scheduled=fill(t.stage.scheduled,{date:new Intl.DateTimeFormat(language,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${stage.date}T12:00:00Z`))});
 async function save(){
   if(lock.current||!command.success||!validDate)return;
   lock.current=true;setSaving(true);onBusyChange(true);setMessage('');
   try{
     await controller.dairyCommand(animal,farm,'dairy-protocol-stage',command.data);
     for(const key of ['dairy-record','dairy-reproduction-summary','dairy-phase-kpis','cattle-protocols','cattle-protocol','agenda','home','cattle-costs']){
       void client.invalidateQueries({queryKey:[key]});
     }
     onSaved();
   }catch(error){
     const payload=isAxiosError(error)?error.response?.data:undefined;
     const detail=payload?.error?.detail??payload?.detail;
     const fieldError=payload?.date?.[0]??payload?.step?.[0];
     setMessage(typeof detail==='string'?detail:typeof fieldError==='string'?fieldError:t.failed);
   }finally{lock.current=false;setSaving(false);onBusyChange(false);}
 }
 return <View style={styles.card}>
   <Text accessibilityRole="header" style={styles.heading}>{stage.title}</Text>
   <Text style={styles.body}>{scheduled}</Text>
   {!!stage.instructions&&stage.instructions!==stage.title&&<Text style={styles.body}>{stage.instructions}</Text>}
   <Text style={styles.label}>{t.stage.outcome}</Text>
   <View style={styles.row}>
     <AgendaButton label={t.stage.done} selected={outcome==='done'} disabled={saving} onPress={()=>{setOutcome('done');setMessage('');}}/>
     <AgendaButton label={t.stage.notDone} selected={outcome==='rescheduled'} disabled={saving} onPress={()=>{setOutcome('rescheduled');setMessage('');}}/>
   </View>
   {outcome&&<>
     <Text style={styles.label}>{outcome==='done'?t.stage.performedOn:t.stage.reschedule}</Text>
     <TextInput style={styles.input} accessibilityLabel={outcome==='done'?t.stage.performedOn:t.stage.reschedule}
       placeholder="AAAA-MM-DD" value={date} onChangeText={outcome==='done'?setPerformed:setReschedule} editable={!saving} maxLength={10}/>
     <Text style={styles.label}>{outcome==='done'?t.stage.cost:t.stage.reason}</Text>
     <TextInput style={styles.input} accessibilityLabel={outcome==='done'?t.stage.cost:t.stage.reason}
       value={outcome==='done'?cost:notes} onChangeText={outcome==='done'?setCost:setNotes}
       keyboardType={outcome==='done'?'decimal-pad':'default'} maxLength={outcome==='done'?11:1000} editable={!saving}/>
     {outcome==='rescheduled'&&<Text style={styles.body}>{t.stage.rescheduleHint}</Text>}
   </>}
   {!!message&&<Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
   <View style={styles.row}>
     <AgendaButton label={t.back} onPress={onClose} disabled={saving}/>
     {!!outcome&&<AgendaButton variant="primary" label={t.confirm} busy={saving} onPress={()=>void save()} disabled={saving||!command.success||!validDate}/>}
   </View>
 </View>;
}
