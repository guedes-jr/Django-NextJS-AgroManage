import {useCallback,useEffect,useRef,useState} from 'react';
import {Image,Linking,Share,StyleSheet,Text,View} from 'react-native';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton} from '../agenda/ui';
import {IconTile,ListRow,Notice,SectionLabel} from '../../components/mobile';
import {colors,radius,space,type} from '../../theme/tokens';
import {safePaymentUrl,type InvoicePayment,type PaymentMethod} from '../organization/contracts';
import {firstApiMessage} from '../../services/authApi';
import {billingMessages} from './messages';
import {HomeIcon,type HomeIconName} from '../home/HomeIcon';

const icons:Record<PaymentMethod,HomeIconName>={pix:'qr',boleto:'barcode',credit_card:'card'};

export function InvoicePaymentOptions({invoiceId,offered,singleMethod}:{invoiceId:string;offered:PaymentMethod[];singleMethod?:PaymentMethod}){
 const {controller,language}=useAuth();
 const t=billingMessages[language];
 const [selected,setSelected]=useState<PaymentMethod|null>(null);
 const [option,setOption]=useState<InvoicePayment|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const label:Record<PaymentMethod,string>={pix:t.generatePix,boleto:t.boleto,credit_card:t.card};
 const date=(value:string)=>new Date(value.length===10?`${value}T12:00:00`:value).toLocaleString(language,value.length===10?{dateStyle:'short'}:{dateStyle:'short',timeStyle:'short'});

 const open=async(url:string)=>{
  const safe=safePaymentUrl(url);
  if(!safe)return;
  try{setNotice('');await Linking.openURL(safe);}catch{setNotice(t.openFailed);}
 };
 const share=async(value:string)=>{
  try{setNotice('');await Share.share({message:value});}catch{setNotice(t.shareFailed);}
 };
 const choose=useCallback(async(method:PaymentMethod)=>{
  setSelected(method);setOption(null);setError('');setNotice('');setBusy(true);
  try{
   const data=await controller.invoicePayment(invoiceId,method);
   const available=method==='pix'?data.pix_qr_image||data.pix_copy_paste
    :method==='boleto'?data.digitable_line||safePaymentUrl(data.bank_slip_url)
     :safePaymentUrl(data.payment_url);
   if(!available)throw new Error('Missing payment instructions');
   setOption(data);
  }catch(error){
   setError(firstApiMessage((error as {response?:{data?:unknown}})?.response?.data)??t.optionError);
  }finally{setBusy(false);}
 },[controller,invoiceId,t.optionError]);
 const opened=useRef(false);
 useEffect(()=>{
  if(!singleMethod||opened.current)return;
  opened.current=true;
  void choose(singleMethod);
 },[choose,singleMethod]);

 return <>
     {!singleMethod&&!offered.length&&<Notice tone="neutral" text={t.noMethods}/>}
     {!singleMethod&&!!offered.length&&<SectionLabel title={t.choose}/>}
     {!singleMethod&&offered.map(method=><ListRow key={method} title={label[method]} selected={selected===method} disabled={busy}
      leading={<IconTile tone="brand"><HomeIcon name={icons[method]} size={17} color={colors.primary}/></IconTile>}
      style={styles.method} onPress={()=>void choose(method)}/>)}
     {selected&&<View style={styles.details} accessibilityLiveRegion="polite">
      {busy&&<Text style={type.meta}>{t.loading}</Text>}
      {!!error&&<><Notice tone="danger" text={error}/>{singleMethod&&<AgendaButton label={t.retry} onPress={()=>void choose(singleMethod)}/>}</>}
      {option?.method==='boleto'&&<>
       {!!option.due_date&&<Text style={type.meta}>{t.newDue}: {date(option.due_date)}</Text>}
       {!!option.digitable_line&&<><Text style={type.meta}>{t.line}</Text><Text selectable style={[type.body,type.numeric]}>{option.digitable_line}</Text><AgendaButton label={t.share} onPress={()=>void share(option.digitable_line)}/></>}
       {!!safePaymentUrl(option.bank_slip_url)&&<AgendaButton variant="primary" label={t.openBoleto} onPress={()=>void open(option.bank_slip_url)}/>}
      </>}
      {option?.method==='pix'&&<>
       {!!option.pix_qr_image&&<Image accessibilityLabel={t.pix} source={{uri:`data:image/png;base64,${option.pix_qr_image}`}} style={styles.qr}/>}
       <Text style={type.meta}>{t.pixHelp}</Text>
       {!!option.pix_copy_paste&&<><Text style={type.meta}>{t.pixCode}</Text><Text selectable style={type.caption}>{option.pix_copy_paste}</Text><AgendaButton variant="primary" label={t.share} onPress={()=>void share(option.pix_copy_paste)}/></>}
       {!!option.expires_at&&<Text style={type.caption}>{t.expires} {date(option.expires_at)}</Text>}
      </>}
      {option?.method==='credit_card'&&<>
       <Text style={type.meta}>{t.cardHelp}</Text>
       {!!safePaymentUrl(option.payment_url)&&<AgendaButton variant="primary" label={t.payCard} onPress={()=>void open(option.payment_url)}/>}
      </>}
     </View>}
    {!!notice&&<Notice tone="danger" text={notice}/>}
 </>;
}

const styles=StyleSheet.create({
 method:{padding:space.sm,minHeight:44},
 details:{gap:space.sm,padding:space.md,borderRadius:radius.md,backgroundColor:colors.background,borderWidth:1,borderColor:colors.borderSoft},
 qr:{width:'100%',maxWidth:176,aspectRatio:1,alignSelf:'center',borderRadius:radius.sm,backgroundColor:colors.surface},
});
