import { Redirect } from 'expo-router';

/** The monthly milk closing was removed from Pecuária leiteira: old links return to the milk screen. */
export default function MilkClosingRoute() {
  return <Redirect href="/milk"/>;
}
