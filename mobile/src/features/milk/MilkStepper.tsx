import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {colors,radius,space,touchTarget,type} from '../../theme/tokens';

// Values travel with a dot ("11.5"); people see and type a comma ("11,5").
const shown=(value:string)=>value==='0'?'':value.replace('.',',');

export function MilkStepper({label,unit,value,onChange,step,disabled}:{label:string;unit:string;value:string;onChange:(value:string)=>void;step:number;disabled?:boolean}){
 const amount=Number(value.replace(',','.'))||0;
 const bump=(direction:1|-1)=>onChange(String(Math.max(0,Math.round((amount+direction*step)*100)/100)));
 const stepLabel=String(step).replace('.',',');
 return <View style={st.field}>
  <Text style={st.label} maxFontSizeMultiplier={1.6}>{label} ({unit})</Text>
  <View style={[st.box,disabled&&st.disabled]}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${label} −${stepLabel}`} disabled={disabled||amount<=0} onPress={()=>bump(-1)} style={({pressed})=>[st.button,pressed&&st.pressed]}><Text style={st.sign}>−</Text></Pressable>
   <TextInput accessibilityLabel={`${label} (${unit})`} value={shown(value)} placeholder="0,0" placeholderTextColor={colors.muted} editable={!disabled} keyboardType="decimal-pad" maxLength={10} selectTextOnFocus
    onChangeText={text=>{const next=text.replace(',','.');if(/^\d{0,7}(\.\d{0,2})?$/.test(next))onChange(next||'0');}} style={st.input}/>
   <Pressable accessibilityRole="button" accessibilityLabel={`${label} +${stepLabel}`} disabled={disabled} onPress={()=>bump(1)} style={({pressed})=>[st.button,pressed&&st.pressed]}><Text style={st.sign}>+</Text></Pressable>
  </View>
 </View>;
}

export function MilkTotal({label,value}:{label:string;value:string}){
 return <View style={st.field}><Text style={st.label} maxFontSizeMultiplier={1.6}>{label}</Text><View style={st.total}><Text style={st.totalText}>{value}</Text></View></View>;
}

const st=StyleSheet.create({
 field:{flexGrow:1,flexBasis:150,minWidth:140,gap:space.xs},
 label:{fontSize:13,fontWeight:'700',color:colors.text},
 box:{flexDirection:'row',minHeight:touchTarget,borderWidth:1,borderColor:colors.inputBorder,borderRadius:radius.sm,backgroundColor:colors.surface,overflow:'hidden'},
 disabled:{opacity:0.55},
 button:{width:touchTarget,alignItems:'center',justifyContent:'center',backgroundColor:colors.softStrong},
 pressed:{backgroundColor:colors.primarySoft},
 sign:{fontSize:20,fontWeight:'700',color:colors.text},
 input:{flex:1,minWidth:0,paddingHorizontal:space.sm,fontSize:16,fontWeight:'700',color:colors.text,textAlign:'center',...type.numeric},
 total:{minHeight:touchTarget,alignItems:'center',justifyContent:'center',borderRadius:radius.sm,backgroundColor:colors.successSurface},
 totalText:{fontSize:18,fontWeight:'800',color:colors.success,...type.numeric},
});
