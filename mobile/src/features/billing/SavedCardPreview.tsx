import {StyleSheet,Text,View} from 'react-native';
import {StatusPill} from '../agenda/ui';
import {HomeIcon} from '../home/HomeIcon';
import {colors,radius,space,type} from '../../theme/tokens';
import {cardLabel,type SavedCard} from './savedCardContracts';

export function SavedCardPreview({card,defaultLabel,compact=false}:{
 card:SavedCard;defaultLabel:string;compact?:boolean;
}){
 const mastercard=card.brand.toLowerCase().replace(/\s/g,'')==='mastercard';
 return <View style={[styles.card,compact&&styles.compact]} accessible
  accessibilityLabel={card.is_default?`${cardLabel(card)} · ${defaultLabel}`:cardLabel(card)}>
  <View style={styles.pattern}/>
  <View style={styles.row}>
   <View style={styles.brand}><HomeIcon name="leaf" size={18} color={colors.surface}/><Text style={styles.text}>Fazenda Mais</Text></View>
   {card.is_default&&<StatusPill label={defaultLabel} tone="success"/>}
  </View>
  <View style={styles.chip}/>
  <View style={styles.row}>
   <Text style={[styles.text,type.numeric]}>•••• •••• •••• {card.last_four}</Text>
   {mastercard?<View style={styles.network}><View style={styles.firstCircle}/><View style={styles.secondCircle}/></View>
    :!!card.brand&&<Text style={styles.text}>{card.brand}</Text>}
  </View>
 </View>;
}

const styles=StyleSheet.create({
 card:{width:'100%',maxWidth:380,minHeight:155,justifyContent:'space-between',gap:space.sm,padding:space.md,backgroundColor:colors.forest,borderRadius:radius.lg,borderWidth:1,borderColor:'#2a6945',overflow:'hidden'},
 compact:{minHeight:120,padding:space.sm},
 pattern:{position:'absolute',right:-66,top:-103,width:215,height:215,borderWidth:17,borderColor:'#c8ecc420',borderRadius:110,borderTopRightRadius:28,transform:[{rotate:'-30deg'}]},
 row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:space.xs},
 brand:{flexDirection:'row',alignItems:'center',gap:space.xs},
 text:{...type.recordTitle,color:colors.surface},
 chip:{width:29,height:20,borderRadius:5,backgroundColor:'#e0c88d',borderWidth:1,borderColor:'#c2a66b'},
 network:{flexDirection:'row',alignItems:'center'},
 firstCircle:{width:22,height:22,borderRadius:11,backgroundColor:'#e52b2e'},
 secondCircle:{width:22,height:22,borderRadius:11,marginStart:-7,backgroundColor:'#ff9d1c',opacity:.94},
});
