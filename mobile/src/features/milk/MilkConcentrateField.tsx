import {useState} from 'react';
import {Pressable,StyleSheet,Switch,Text,View} from 'react-native';
import type {Language} from '../../i18n/messages';
import {colors,radius,space,touchTarget} from '../../theme/tokens';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {MilkStepper} from './MilkStepper';
import type {Worksheet,WorksheetValues} from './dairyWorksheetContracts';

type Feed=WorksheetValues['feeds'][number];
const pt={add:'+ Ração (opcional)',title:'Ração concentrada',remove:'Tirar ração',quantity:'Quantidade',none:'Cadastre uma ração em kg no estoque para lançar aqui.',stock:'Estoque',thenFeed:'Lançar a ração do dia em seguida',thenFeedHint:'Depois de salvar, abre o trato do lote com o concentrado.'};
export const milkConcentrateMessages:Record<Language,typeof pt>={
 'pt-BR':pt,'pt-PT':{...pt,none:'Registe uma ração em kg no stock para a lançar aqui.',stock:'Stock',thenFeed:'Registar a ração do dia a seguir',thenFeedHint:'Depois de guardar, abre o trato do lote com o concentrado.'},
 en:{add:'+ Feed (optional)',title:'Concentrate',remove:'Remove feed',quantity:'Quantity',none:'Add a feed measured in kg to the stock to record it here.',stock:'Stock',thenFeed:'Record the day’s feed next',thenFeedHint:'After saving, opens the group feeding with the concentrate.'},
 es:{add:'+ Ración (opcional)',title:'Concentrado',remove:'Quitar ración',quantity:'Cantidad',none:'Registre una ración en kg en el inventario para cargarla aquí.',stock:'Inventario',thenFeed:'Registrar la ración del día a continuación',thenFeedHint:'Después de guardar, abre la alimentación del lote con el concentrado.'},
};

// Optional concentrate given during milking, recorded with the cow's milk. Only the concentrate slot changes:
// silage and mineral already stored for the cow go back as they are.
export function MilkConcentrateField({feeds,products,disabled,language,onChange}:{
 feeds:Feed[];products:Worksheet['products'];disabled:boolean;language:Language;onChange:(feeds:Feed[])=>void;
}){
 const t=milkConcentrateMessages[language];
 const current=feeds.find(feed=>feed.slot==='concentrate');
 const [open,setOpen]=useState(!!current);
 const others=feeds.filter(feed=>feed.slot!=='concentrate');
 const set=(next:Partial<Feed>)=>onChange([...others,{slot:'concentrate',item:current?.item||products[0]?.id||'',quantity_kg:current?.quantity_kg||'0',...next}]);
 if(!open&&!current)return <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>setOpen(true)} hitSlop={8} style={({pressed})=>[st.toggle,pressed&&{opacity:.7},disabled&&{opacity:.55}]}>
  <View style={st.badge}><Text style={st.toggleText}>{t.add}</Text></View>
 </Pressable>;
 const stock=products.find(product=>product.id===current?.item)?.stock_kg;
 return <View style={st.box}>
  <View style={st.head}>
   <Text style={ui.label}>{t.title}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel={t.remove} disabled={disabled} onPress={()=>{onChange(others);setOpen(false);}} style={({pressed})=>[st.remove,pressed&&{opacity:.7}]}>
    <Text style={st.removeText}>{t.remove}</Text>
   </Pressable>
  </View>
  {!products.length?<Text style={ui.muted}>{t.none}</Text>:<>
   <View style={ui.row}>{products.map(product=><AgendaButton key={product.id} label={product.name} selected={current?.item===product.id} disabled={disabled} onPress={()=>set({item:product.id})}/>)}</View>
   <MilkStepper label={t.quantity} unit="kg" step={0.5} value={current?.quantity_kg||'0'} disabled={disabled} onChange={value=>set({quantity_kg:value})}/>
   {stock!=null&&<Text style={ui.muted}>{t.stock}: {new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(Number(stock))} kg</Text>}
  </>}
 </View>;
}

/** Drops an incomplete concentrate line (no product or no quantity) before sending. */
export function completeFeeds(feeds:Feed[]):Feed[]{
 return feeds.filter(feed=>feed.slot!=='concentrate'||(!!feed.item&&Number(feed.quantity_kg)>0));
}

const st=StyleSheet.create({
 // Badge-shaped trigger: compact pill inside a full-size touch area.
 toggle:{alignSelf:'flex-start',minHeight:touchTarget,justifyContent:'center'},
 badge:{paddingVertical:6,paddingHorizontal:space.md,borderRadius:999,borderWidth:1,borderColor:colors.primary,backgroundColor:colors.primarySoft},
 toggleText:{fontSize:14,fontWeight:'700',color:colors.primary},
 box:{gap:space.sm,padding:space.md,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.md,backgroundColor:colors.surface},
 head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:space.sm,flexWrap:'wrap'},
 remove:{minHeight:touchTarget,justifyContent:'center',paddingHorizontal:space.sm},
 removeText:{fontSize:14,fontWeight:'600',color:colors.muted},
 switchRow:{flexDirection:'row',alignItems:'center',gap:space.md,minHeight:touchTarget},
});

// Total production (farm): the concentrate is recorded right after, on the group feeding screen.
export function MilkThenFeedSwitch({value,disabled,language,onChange}:{value:boolean;disabled:boolean;language:Language;onChange:(value:boolean)=>void}){
 const t=milkConcentrateMessages[language];
 return <View style={st.switchRow}>
  <View style={{flex:1,gap:2}}><Text style={ui.body}>{t.thenFeed}</Text><Text style={ui.muted}>{t.thenFeedHint}</Text></View>
  <Switch accessibilityLabel={t.thenFeed} value={value} disabled={disabled} onValueChange={onChange} trackColor={{true:colors.primary,false:colors.borderSoft}}/>
 </View>;
}
