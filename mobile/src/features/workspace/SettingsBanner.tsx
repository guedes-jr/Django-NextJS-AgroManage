import {type ReactNode} from 'react';
import {Image,StyleSheet,Text,View,type ViewProps} from 'react-native';
import {colors,radius,space,type} from '../../theme/tokens';
import {HomeIcon,type HomeIconName} from '../home/HomeIcon';

export function SettingsBanner({title,subtitle,icon,rural=false,action,onLayout}:{
 title:string;
 subtitle?:string;
 icon:HomeIconName;
 rural?:boolean;
 action?:ReactNode;
 onLayout?:ViewProps['onLayout'];
}){
 return <View style={styles.banner} onLayout={onLayout}>
  {rural?<Image source={require('../../../assets/auth-landscape.png')} resizeMode="cover" style={styles.image} accessible={false}/>:
   <View pointerEvents="none" style={[styles.wave,{transform:[{rotate:'-14deg'}]}]} aria-hidden/>}
  <View style={styles.icon}><HomeIcon name={icon} size={23} color={colors.primary}/></View>
  <View style={styles.copy}>
   <Text accessibilityRole="header" style={type.sectionTitle}>{title}</Text>
   {!!subtitle&&<Text style={type.meta}>{subtitle}</Text>}
  </View>
  {action}
 </View>;
}

const styles=StyleSheet.create({
 banner:{position:'relative',overflow:'hidden',minHeight:64,flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:space.sm,
  padding:space.md,borderWidth:1,borderColor:colors.borderSoft,borderRadius:radius.lg,backgroundColor:colors.primarySoft},
 icon:{width:42,height:42,borderRadius:radius.md,alignItems:'center',justifyContent:'center',backgroundColor:colors.softStrong},
 copy:{flexGrow:1,flexShrink:1,flexBasis:150,minWidth:0,gap:space.xs},
 wave:{position:'absolute',right:-36,bottom:-86,width:'58%',height:123,borderRadius:96,backgroundColor:colors.primary,opacity:0.12},
 image:{position:'absolute',right:0,top:0,bottom:0,width:'58%',height:'100%',opacity:0.28},
});
