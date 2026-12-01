import {useRef,useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {isAxiosError} from 'axios';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles} from '../agenda/ui';
import {calendarDay} from '../agenda/contracts';
import {SearchPicker} from '../../components/mobile/SearchPicker';
import {SectionLabel} from '../../components/mobile';
import {vaccinationMessages} from '../clinic/vaccinationMessages';
import type {Vaccine} from '../clinic/vaccinationContracts';
import {dairyVaccinationInputSchema,dairyVaccineDoseTypes} from './dairyReproductionContracts';
import {dairyReproductionMessages,fill} from './dairyReproductionMessages';

const blank=(key:number)=>({key,vaccine:null as Vaccine|null,external:false,name:'',dose:'',type:'unica' as typeof dairyVaccineDoseTypes[number]});
type Row=ReturnType<typeof blank>;

export function DairyVaccinationForm({animal,farm,onClose,onSaved,onBusyChange}:{
 animal:string;farm:string;onClose:()=>void;onSaved:()=>void;onBusyChange:(busy:boolean)=>void;
}){
 const {controller,language}=useAuth(),t=vaccinationMessages[language],copy=dairyReproductionMessages[language];
 const [key]=useState(randomUUID),[date,setDate]=useState(calendarDay),[notes,setNotes]=useState('');
 const [rows,setRows]=useState(()=>[blank(0)]),[picker,setPicker]=useState<number|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const nextRow=useRef(1),submitting=useRef(false);
 const update=(row:number,values:Partial<Row>)=>{
   setRows(current=>current.map(item=>item.key===row?{...item,...values}:item));
   setError('');
 };
 const save=async()=>{
   if(submitting.current)return;
   const parsed=dairyVaccinationInputSchema.safeParse({
     request_key:key,application_date:date,notes,doses:rows.map(row=>({
       vaccine_item:row.external?null:row.vaccine?.id??null,vaccine_name:row.external?row.name:'',
       dosage_ml:row.dose.trim().replace(',','.')||null,dose_type:row.type,
     })),
   });
   if(!parsed.success||date>calendarDay()){setError(t.invalid);return;}
   submitting.current=true;setBusy(true);setError('');onBusyChange(true);
   try{await controller.dairyVaccinate(animal,farm,parsed.data);onSaved();}
   catch(reason){
     const flatten=(value:unknown):string[]=>typeof value==='string'?[value]:value&&typeof value==='object'?Object.values(value).flatMap(flatten):[];
     setError(isAxiosError(reason)?flatten(reason.response?.data?.error?.detail??reason.response?.data).join(' ').slice(0,500)||t.failed:t.failed);
   }finally{submitting.current=false;setBusy(false);onBusyChange(false);}
 };
 return <View style={styles.card}>
   <SectionLabel title={copy.action.vaccination}/>
   <Text style={styles.muted}>{copy.vaccineHint}</Text>
   <Text style={styles.label}>{t.date}</Text>
   <TextInput style={styles.input} accessibilityLabel={t.date} maxLength={10} value={date} onChangeText={setDate} editable={!busy}/>
   {rows.map((row,index)=><View key={row.key} style={styles.card}>
     <SectionLabel title={fill(copy.vaccineRow,{value:index+1})}/>
     <View style={styles.row}>
       <AgendaButton label={row.vaccine?.name??t.vaccine} selected={!row.external&&!!row.vaccine} disabled={busy}
         onPress={()=>setPicker(row.key)}/>
       <AgendaButton label={copy.vaccineExternal} selected={row.external} disabled={busy}
         onPress={()=>update(row.key,{external:true,vaccine:null})}/>
     </View>
     {row.external&&<>
       <Text style={styles.label}>{copy.vaccineName}</Text>
       <TextInput style={styles.input} accessibilityLabel={copy.vaccineName} value={row.name} maxLength={100} editable={!busy}
         onChangeText={name=>update(row.key,{name})}/>
     </>}
     <Text style={styles.label}>{t.dose}</Text>
     <TextInput style={styles.input} accessibilityLabel={`${t.dose} · ${index+1}`} value={row.dose} maxLength={7}
       keyboardType="decimal-pad" editable={!busy} onChangeText={dose=>update(row.key,{dose})}/>
     <Text style={styles.label}>{t.type}</Text>
     <View style={styles.row}>{dairyVaccineDoseTypes.map(type=><AgendaButton key={type} label={t.doseTypes[type]??type}
       selected={row.type===type} disabled={busy} onPress={()=>update(row.key,{type})}/>)}</View>
     {rows.length>1&&<AgendaButton label={fill(copy.vaccineRemove,{value:index+1})} disabled={busy}
       onPress={()=>{setRows(current=>current.filter(item=>item.key!==row.key));setError('');}}/>}
   </View>)}
   <AgendaButton label={copy.vaccineAdd} disabled={busy||rows.length>=20} onPress={()=>{
     const row=blank(nextRow.current++);setRows(current=>[...current,row]);
   }}/>
   <Text style={styles.label}>{t.notes}</Text>
   <TextInput style={styles.input} accessibilityLabel={t.notes} value={notes} maxLength={2000} multiline editable={!busy} onChangeText={setNotes}/>
   {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
   <AgendaButton variant="primary" label={t.confirm} busy={busy} disabled={busy} onPress={()=>void save()}/>
   <AgendaButton label={copy.back} disabled={busy} onPress={onClose}/>
   {picker!==null&&<SearchPicker<Vaccine> title={t.vaccine} language={language} searchPlaceholder={t.search}
     emptyLabel={t.empty} errorLabel={copy.error} selectLabel={t.pick} queryKey={['dairy-vaccines',animal,farm]}
     fetchPage={(page,search,signal)=>controller.dairyVaccines(animal,farm,page,search,signal)} keyExtractor={item=>item.id}
     row={item=>({title:item.name,subtitle:item.configured?undefined:t.unconfigured,
       disabled:!item.configured||rows.some(row=>row.key!==picker&&row.vaccine?.id===item.id)})}
     onSelect={vaccine=>{update(picker,{external:false,vaccine,name:''});setPicker(null);}} onClose={()=>setPicker(null)}/>}
 </View>;
}
