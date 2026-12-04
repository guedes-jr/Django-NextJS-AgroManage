import {type ReactNode} from 'react';
import {Image,StyleSheet,Text,View,type ViewProps} from 'react-native';
import {colors,radius,space,type} from '../../theme/tokens';
import {HomeIcon,type HomeIconName} from '../home/HomeIcon';

export function SettingsBanner({title,subtitle,icon,action,onLayout}:{
 title:string;
 subtitle?:string;
 icon:HomeIconName;
 action?:ReactNode;
 onLayout?:ViewProps['onLayout'];
}){
 return <View style={styles.banner} onLayout={onLayout}>
  <Image source={require('../../../assets/auth-landscape.png')} resizeMode="cover" style={styles.image} accessible={false}/>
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
 image:{position:'absolute',right:0,top:0,bottom:0,width:'58%',height:'100%',opacity:0.28},
});
