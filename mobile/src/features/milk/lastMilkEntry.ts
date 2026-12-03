import * as SecureStore from 'expo-secure-store';
import {z} from 'zod';

// Last per-cow milk entry per farm on this device, used only to prefill the next form.
// Nothing is sent until the user reviews and confirms.
const value=z.object({morning:z.string(),afternoon:z.string(),evening:z.string(),oxytocin_ml:z.string(),discarded_liters:z.string(),discard_reason:z.string().max(200)});
export type LastCowMilk=z.infer<typeof value>;
const key=(farm:string)=>`fazenda.milk-last.${z.uuid().parse(farm)}`;

export async function readLastCowMilk(farm:string):Promise<LastCowMilk|null>{
 try{const raw=await SecureStore.getItemAsync(key(farm));if(!raw)return null;const parsed=value.safeParse(JSON.parse(raw));return parsed.success?parsed.data:null;}
 catch{return null;}
}

export async function saveLastCowMilk(farm:string,entry:LastCowMilk){
 try{await SecureStore.setItemAsync(key(farm),JSON.stringify(value.parse(entry)));}catch{/* prefill is a convenience */}
}
