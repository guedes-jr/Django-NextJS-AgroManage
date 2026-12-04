import {useState} from 'react';
import {Text,View} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useRouter} from 'expo-router';
import {useAuth} from '../auth/AuthProvider';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {ErrorState,Notice,SelectChip,SkeletonList} from '../../components/mobile';
import {space,type} from '../../theme/tokens';
import {firstApiMessage} from '../../services/authApi';
import {InvoicePaymentOptions} from './InvoicePaymentOptions';
import {billingMessages} from './messages';
import {savedCardMessages} from './savedCardMessages';
import {SavedCardPreview} from './SavedCardPreview';
import {cardLabel} from './savedCardContracts';

export function SavedCardPayment({invoiceId,amount,expectedAmount,canManage,onPaid}:{
 invoiceId:string;amount:string;expectedAmount:string;canManage:boolean;onPaid:()=>void;
}){
 const {controller,language}=useAuth();
 const router=useRouter();
 const t=savedCardMessages[language],billing=billingMessages[language];
 const query=useQuery({queryKey:['saved-subscription-cards'],queryFn:({signal})=>controller.savedCards(signal)});
 const [picked,setPicked]=useState('');
 const [useHosted,setUseHosted]=useState(false);
 const [busy,setBusy]=useState(false);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const cards=query.data?.cards??[];
 const lastUsed=cards.filter(card=>card.last_used_at).sort((a,b)=>Date.parse(b.last_used_at!)-Date.parse(a.last_used_at!))[0];
 const selected=cards.find(card=>card.id===picked)??lastUsed??cards.find(card=>card.is_default)??cards[0];

 const pay=async()=>{
  if(!selected||busy||pending)return;
  setBusy(true);setError('');
  try{
   const result=await controller.payWithSavedCard(invoiceId,selected.id,expectedAmount);
   setPending(true);
   if(result.status==='paid')onPaid();
  }catch(error){
   const detail=firstApiMessage((error as {response?:{data?:unknown}})?.response?.data);
   if(detail)setError(detail);
   else setPending(true);
  }finally{setBusy(false);}
 };

 if(query.isPending)return <SkeletonList rows={1}/>;
 if(query.isError)return <ErrorState message={t.loadError} language={language} onRetry={()=>void query.refetch()}/>;
 if(!query.data?.available||useHosted)return <InvoicePaymentOptions invoiceId={invoiceId} offered={['credit_card']} singleMethod="credit_card"/>;
 if(pending)return <Notice tone="info" text={t.pending}/>;

 return <View style={ui.card}>
  {!!selected&&<SavedCardPreview card={selected} defaultLabel={t.default} compact/>}
  {!!selected?.last_used_at&&<Text style={type.meta}>{t.lastUsed.replace('{date}',new Date(selected.last_used_at).toLocaleDateString(language))}</Text>}
  {!!cards.length&&<>
   <Text style={type.recordTitle}>{t.choose}</Text>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:space.sm}} pointerEvents={busy?'none':'auto'}>
    {cards.map(card=><SelectChip key={card.id} label={cardLabel(card)} value={card.is_default?t.default:undefined} active={card.id===selected?.id} onPress={()=>{if(!busy)setPicked(card.id);}}/>)}
   </View>
  </>}
  {!cards.length&&<Notice tone="neutral" text={t.empty}/>}
  {!!error&&<Notice tone="danger" text={error}/>}
  {!!selected&&<AgendaButton variant="primary" label={t.pay.replace('{amount}',amount)} busy={busy} disabled={busy} onPress={()=>void pay()}/>}
  {canManage&&<AgendaButton label={t.manage} disabled={busy} onPress={()=>router.push('/organization-cards')}/>}
  {!canManage&&!cards.length&&<AgendaButton label={billing.payCard} onPress={()=>setUseHosted(true)}/>}
 </View>;
}
