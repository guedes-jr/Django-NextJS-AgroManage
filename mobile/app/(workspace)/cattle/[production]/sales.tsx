import {useLocalSearchParams} from 'expo-router';
import {CattleSalesScreen} from '../../../../src/features/cattle/SaleScreens';
import {DairySalesScreen} from '../../../../src/features/cattle/DairySalesScreens';

/** Pecuária leiteira sells animals (as in the web); beef keeps the lot sales. */
export default function CattleSalesRoute(){
 const {production}=useLocalSearchParams<{production?:string}>();
 return production==='dairy'?<DairySalesScreen/>:<CattleSalesScreen/>;
}
