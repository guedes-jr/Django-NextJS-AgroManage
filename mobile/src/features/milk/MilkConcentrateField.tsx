import {StyleSheet,Switch,Text,View} from 'react-native';
import type {Language} from '../../i18n/messages';
import {colors,radius,space,touchTarget} from '../../theme/tokens';
import {AgendaButton,styles as ui} from '../agenda/ui';
import {MilkStepper} from './MilkStepper';
import type {Worksheet} from './dairyWorksheetContracts';
import {feedShortages,type MilkFeed} from './milkFeedContracts';

export {completeFeeds,feedShortages} from './milkFeedContracts';

type Copy={title:string;hint:string;product:string;quantity:string;none:string;stock:string;
 shortNone:(product:string)=>string;shortSome:(kg:string,product:string)=>string;blocked:string;thenFeed:string;thenFeedHint:string};
const pt:Copy={title:'Ração concentrada',hint:'Dada na ordenha, conforme a produção da vaca. Deixe 0 se não houve.',product:'Produto',quantity:'Quantidade',
 none:'Cadastre uma ração em kg no estoque para lançar aqui.',stock:'Estoque',
 shortNone:product=>`${product} não tem estoque utilizável nesta data (lote vencido, inativo ou com entrada depois desta data). Dê entrada no Estoque ou deixe a quantidade em 0.`,
 shortSome:(kg,product)=>`Só há ${kg} kg de ${product} utilizáveis nesta data. Diminua a quantidade ou dê entrada no Estoque.`,
 blocked:'Confira a ração concentrada: falta estoque para a quantidade informada.',
 thenFeed:'Lançar a ração concentrada em seguida',thenFeedHint:'Depois de salvar, abre o trato do lote para lançar o concentrado.'};
export const milkConcentrateMessages:Record<Language,Copy>={
 'pt-BR':pt,
 'pt-PT':{...pt,none:'Registe uma ração em kg no stock para a lançar aqui.',stock:'Stock',
  shortNone:product=>`${product} não tem stock utilizável nesta data (lote vencido, inativo ou com entrada depois desta data). Dê entrada no Stock ou deixe a quantidade em 0.`,
  shortSome:(kg,product)=>`Só há ${kg} kg de ${product} utilizáveis nesta data. Diminua a quantidade ou dê entrada no Stock.`,
  blocked:'Confira a ração concentrada: falta stock para a quantidade indicada.',
  thenFeed:'Registar a ração concentrada a seguir',thenFeedHint:'Depois de guardar, abre o trato do lote para registar o concentrado.'},
 en:{title:'Concentrate',hint:'Given at milking, according to the cow’s production. Leave 0 if none.',product:'Product',quantity:'Quantity',
  none:'Add a feed measured in kg to the stock to record it here.',stock:'Stock',
  shortNone:product=>`${product} has no usable stock on this date (expired, inactive or received after this date). Add stock in Inventory or leave the quantity at 0.`,
  shortSome:(kg,product)=>`Only ${kg} kg of ${product} are usable on this date. Lower the quantity or add stock in Inventory.`,
  blocked:'Check the concentrate: there is not enough stock for the quantity entered.',
  thenFeed:'Record the concentrate next',thenFeedHint:'After saving, opens the group feeding to record the concentrate.'},
 es:{title:'Concentrado',hint:'Se da en el ordeño, según la producción de la vaca. Deje 0 si no hubo.',product:'Producto',quantity:'Cantidad',
  none:'Registre una ración en kg en el inventario para cargarla aquí.',stock:'Inventario',
  shortNone:product=>`${product} no tiene inventario utilizable en esta fecha (lote vencido, inactivo o con entrada posterior). Registre una entrada en el inventario o deje la cantidad en 0.`,
  shortSome:(kg,product)=>`Solo hay ${kg} kg de ${product} utilizables en esta fecha. Reduzca la cantidad o registre una entrada en el inventario.`,
  blocked:'Revise el concentrado: falta inventario para la cantidad indicada.',
  thenFeed:'Registrar el concentrado a continuación',thenFeedHint:'Después de guardar, abre la alimentación del lote para registrar el concentrado.'},
};

// Concentrate given during milking, always visible below the notes: 0 kg sends nothing.
// Only the concentrate is edited here; roughage and mineral already stored for the day go back unchanged.
export function MilkConcentrateField({feeds,saved,products,disabled,language,onChange}:{
 feeds:MilkFeed[];saved:MilkFeed[];products:Worksheet['products'];disabled:boolean;language:Language;onChange:(feeds:MilkFeed[])=>void;
}){
 const t=milkConcentrateMessages[language];
 const number=(value:number)=>new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(value);
 const current=feeds.find(feed=>feed.slot==='concentrate');
 const item=current?.item||products[0]?.id||'';
 const set=(next:Partial<MilkFeed>)=>onChange([...feeds.filter(feed=>feed.slot!=='concentrate'),{slot:'concentrate',item,quantity_kg:current?.quantity_kg??'0',...next}]);
 const shortage=feedShortages(feeds,saved,products).find(row=>row.slot==='concentrate');
 const stock=products.find(product=>product.id===item)?.stock_kg;
 return <View style={[st.box,!!shortage&&st.boxInvalid]}>
  <Text style={ui.title}>{t.title}</Text>
  {!products.length?<Text style={ui.muted}>{t.none}</Text>:<>
   {products.length>1&&<><Text style={ui.label}>{t.product}</Text>
    <View style={ui.row}>{products.map(product=><AgendaButton key={product.id} label={product.name} selected={item===product.id} disabled={disabled} onPress={()=>set({item:product.id})}/>)}</View></>}
   <MilkStepper label={products.length>1?t.quantity:`${t.quantity} · ${products[0]?.name??""}`} unit="kg" step={0.5} value={current?.quantity_kg||'0'} disabled={disabled} onChange={value=>set({quantity_kg:value})}/>
   {shortage?<Text style={st.warn} accessibilityRole="alert">{shortage.available>0?t.shortSome(number(shortage.available),shortage.name):t.shortNone(shortage.name)}</Text>
    :<Text style={ui.muted}>{t.hint}{stock!=null?` · ${t.stock}: ${number(Number(stock))} kg`:''}</Text>}
  </>}
 </View>;
}

// Total production (farm): the concentrate is recorded right after, on the group feeding screen.
export function MilkThenFeedSwitch({value,disabled,language,onChange}:{value:boolean;disabled:boolean;language:Language;onChange:(value:boolean)=>void}){
 const t=milkConcentrateMessages[language];
 return <View style={st.switchRow}>
  <View style={{flex:1,gap:2}}><Text style={ui.body}>{t.thenFeed}</Text><Text style={ui.muted}>{t.thenFeedHint}</Text></View>
  <Switch accessibilityLabel={t.thenFeed} value={value} disabled={disabled} onValueChange={onChange} trackColor={{true:colors.primary,false:colors.borderSoft}}/>
 </View>;
}

const st=StyleSheet.create({
 box:{gap:space.sm,padding:space.md,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.md,backgroundColor:colors.surface},
 boxInvalid:{borderColor:colors.error},
 warn:{fontSize:14,lineHeight:20,fontWeight:'600',color:colors.error},
 switchRow:{flexDirection:'row',alignItems:'center',gap:space.md,minHeight:touchTarget},
});
