import {useState} from 'react';
import {Pressable,StyleSheet,Switch,Text,View} from 'react-native';
import type {Language} from '../../i18n/messages';
import {colors,radius,space,touchTarget} from '../../theme/tokens';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {MilkStepper} from './MilkStepper';
import {worksheetSlots,type Worksheet,type WorksheetSlot} from './dairyWorksheetContracts';
import {feedShortages,freeFeedSlots,type MilkFeed} from './milkFeedContracts';

export {completeFeeds,feedShortages} from './milkFeedContracts';

type Copy={add:string;more:string;type:string;remove:string;product:string;quantity:string;none:string;stock:string;
 slots:Record<WorksheetSlot,string>;hints:Record<WorksheetSlot,string>;
 shortNone:(product:string)=>string;shortSome:(kg:string,product:string)=>string;blocked:string;thenFeed:string;thenFeedHint:string};
const pt:Copy={add:'+ Ração (opcional)',more:'+ Outro tipo',type:'Tipo de alimento',remove:'Remover',product:'Produto',quantity:'Quantidade',
 none:'Cadastre uma ração em kg no estoque para lançar aqui.',stock:'Estoque',
 slots:{concentrate:'Ração concentrada',silage:'Volumoso',mineral:'Mineral'},
 hints:{concentrate:'Dada na ordenha, conforme a produção da vaca.',silage:'Silagem, capim ou feno servido no cocho.',mineral:'Sal mineral ou núcleo.'},
 shortNone:product=>`${product} não tem estoque utilizável nesta data (lote vencido, inativo ou com entrada depois desta data). Dê entrada no Estoque ou remova este alimento.`,
 shortSome:(kg,product)=>`Só há ${kg} kg de ${product} utilizáveis nesta data. Diminua a quantidade ou dê entrada no Estoque.`,
 blocked:'Confira a alimentação: falta estoque para a quantidade informada.',
 thenFeed:'Lançar a ração do dia em seguida',thenFeedHint:'Depois de salvar, abre o trato do lote, onde você escolhe volumoso ou concentrado.'};
export const milkConcentrateMessages:Record<Language,Copy>={
 'pt-BR':pt,
 'pt-PT':{...pt,none:'Registe uma ração em kg no stock para a lançar aqui.',stock:'Stock',
  shortNone:product=>`${product} não tem stock utilizável nesta data (lote vencido, inativo ou com entrada depois desta data). Dê entrada no Stock ou remova este alimento.`,
  shortSome:(kg,product)=>`Só há ${kg} kg de ${product} utilizáveis nesta data. Diminua a quantidade ou dê entrada no Stock.`,
  blocked:'Confira a alimentação: falta stock para a quantidade indicada.',
  thenFeed:'Registar a ração do dia a seguir',thenFeedHint:'Depois de guardar, abre o trato do lote, onde escolhe volumoso ou concentrado.'},
 en:{add:'+ Feed (optional)',more:'+ Another type',type:'Feed type',remove:'Remove',product:'Product',quantity:'Quantity',
  none:'Add a feed measured in kg to the stock to record it here.',stock:'Stock',
  slots:{concentrate:'Concentrate',silage:'Roughage',mineral:'Mineral'},
  hints:{concentrate:'Given at milking, according to the cow’s production.',silage:'Silage, grass or hay served in the trough.',mineral:'Mineral salt or premix.'},
  shortNone:product=>`${product} has no usable stock on this date (expired, inactive or received after this date). Add stock in Inventory or remove this feed.`,
  shortSome:(kg,product)=>`Only ${kg} kg of ${product} are usable on this date. Lower the quantity or add stock in Inventory.`,
  blocked:'Check the feeding: there is not enough stock for the quantity entered.',
  thenFeed:'Record the day’s feed next',thenFeedHint:'After saving, opens the group feeding, where you choose roughage or concentrate.'},
 es:{add:'+ Ración (opcional)',more:'+ Otro tipo',type:'Tipo de alimento',remove:'Quitar',product:'Producto',quantity:'Cantidad',
  none:'Registre una ración en kg en el inventario para cargarla aquí.',stock:'Inventario',
  slots:{concentrate:'Concentrado',silage:'Voluminoso',mineral:'Mineral'},
  hints:{concentrate:'Se da en el ordeño, según la producción de la vaca.',silage:'Ensilaje, pasto o heno servido en el comedero.',mineral:'Sal mineral o núcleo.'},
  shortNone:product=>`${product} no tiene inventario utilizable en esta fecha (lote vencido, inactivo o con entrada posterior). Registre una entrada en el inventario o quite este alimento.`,
  shortSome:(kg,product)=>`Solo hay ${kg} kg de ${product} utilizables en esta fecha. Reduzca la cantidad o registre una entrada en el inventario.`,
  blocked:'Revise la alimentación: falta inventario para la cantidad indicada.',
  thenFeed:'Registrar la ración del día a continuación',thenFeedHint:'Después de guardar, abre la alimentación del lote, donde elige voluminoso o concentrado.'},
};

// Optional feeding recorded with the cow's milk. Each line says its type (concentrate given at milking,
// roughage in the trough, mineral), one line per type; missing stock is shown before sending.
export function MilkConcentrateField({feeds,saved,products,disabled,language,onChange}:{
 feeds:MilkFeed[];saved:MilkFeed[];products:Worksheet['products'];disabled:boolean;language:Language;onChange:(feeds:MilkFeed[])=>void;
}){
 const t=milkConcentrateMessages[language];
 const [open,setOpen]=useState(feeds.length>0);
 const number=(value:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(value);
 const free=freeFeedSlots(feeds),shortages=feedShortages(feeds,saved,products);
 const add=()=>{if(free[0])onChange([...feeds,{slot:free[0],item:products[0]?.id??'',quantity_kg:'0'}]);};
 const update=(index:number,next:Partial<MilkFeed>)=>onChange(feeds.map((feed,position)=>position===index?{...feed,...next}:feed));
 const remove=(index:number)=>{const rest=feeds.filter((_,position)=>position!==index);onChange(rest);if(!rest.length)setOpen(false);};
 const badge=(label:string,onPress:()=>void)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({pressed})=>[st.toggle,pressed&&{opacity:.7},disabled&&{opacity:.55}]}>
  <View style={st.badge}><Text style={st.toggleText}>{label}</Text></View>
 </Pressable>;
 if(!open||!feeds.length)return badge(t.add,()=>{setOpen(true);if(!feeds.length)add();});
 if(!products.length)return <Text style={st.warn} accessibilityRole="alert">{t.none}</Text>;
 return <View style={{gap:space.sm}}>
  {feeds.map((feed,index)=>{
   const shortage=shortages.find(row=>row.slot===feed.slot);
   const stock=products.find(product=>product.id===feed.item)?.stock_kg;
   return <View key={feed.slot} style={[st.box,!!shortage&&st.boxInvalid]}>
    <View style={st.head}>
     <Text style={ui.title}>{t.slots[feed.slot]}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel={`${t.remove} · ${t.slots[feed.slot]}`} disabled={disabled} onPress={()=>remove(index)} style={({pressed})=>[st.remove,pressed&&{opacity:.7}]}>
      <Text style={st.removeText}>{t.remove}</Text>
     </Pressable>
    </View>
    <Text style={ui.label}>{t.type}</Text>
    <View style={ui.row}>{worksheetSlots.map(slot=><AgendaButton key={slot} label={t.slots[slot]} selected={feed.slot===slot}
     disabled={disabled||(slot!==feed.slot&&!free.includes(slot))} onPress={()=>update(index,{slot})}/>)}</View>
    <Text style={ui.muted}>{t.hints[feed.slot]}</Text>
    <Text style={ui.label}>{t.product}</Text>
    <View style={ui.row}>{products.map(product=><AgendaButton key={product.id} label={product.name} selected={feed.item===product.id} disabled={disabled} onPress={()=>update(index,{item:product.id})}/>)}</View>
    <MilkStepper label={t.quantity} unit="kg" step={0.5} value={feed.quantity_kg||'0'} disabled={disabled} onChange={value=>update(index,{quantity_kg:value})}/>
    {shortage?<Text style={st.warn} accessibilityRole="alert">{shortage.available>0?t.shortSome(number(shortage.available),shortage.name):t.shortNone(shortage.name)}</Text>
     :stock!=null&&<Text style={ui.muted}>{t.stock}: {number(Number(stock))} kg</Text>}
   </View>;
  })}
  {free.length>0&&badge(t.more,add)}
 </View>;
}

// Total production (farm): the feeding is recorded right after, on the group feeding screen.
export function MilkThenFeedSwitch({value,disabled,language,onChange}:{value:boolean;disabled:boolean;language:Language;onChange:(value:boolean)=>void}){
 const t=milkConcentrateMessages[language];
 return <View style={st.switchRow}>
  <View style={{flex:1,gap:2}}><Text style={ui.body}>{t.thenFeed}</Text><Text style={ui.muted}>{t.thenFeedHint}</Text></View>
  <Switch accessibilityLabel={t.thenFeed} value={value} disabled={disabled} onValueChange={onChange} trackColor={{true:colors.primary,false:colors.borderSoft}}/>
 </View>;
}

const st=StyleSheet.create({
 // Badge-shaped trigger: compact pill inside a full-size touch area.
 toggle:{alignSelf:'flex-start',minHeight:touchTarget,justifyContent:'center'},
 badge:{paddingVertical:6,paddingHorizontal:space.md,borderRadius:999,borderWidth:1,borderColor:colors.primary,backgroundColor:colors.primarySoft},
 toggleText:{fontSize:14,fontWeight:'700',color:colors.primary},
 box:{gap:space.sm,padding:space.md,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.md,backgroundColor:colors.surface},
 boxInvalid:{borderColor:colors.error},
 head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:space.sm,flexWrap:'wrap'},
 remove:{minHeight:touchTarget,justifyContent:'center',paddingHorizontal:space.sm},
 removeText:{fontSize:14,fontWeight:'600',color:colors.muted},
 warn:{fontSize:14,lineHeight:20,fontWeight:'600',color:colors.error},
 switchRow:{flexDirection:'row',alignItems:'center',gap:space.md,minHeight:touchTarget},
});
