import {withSystemUi} from '../../features/security/systemUi';

export function shareReportFile(name:string, content:string, format:'pdf'|'csv') {
 return withSystemUi(async()=>{
  const [{File, Paths}, sharing] = await Promise.all([import('expo-file-system'),import('expo-sharing')]);
  if(!await sharing.isAvailableAsync()) throw new Error('Sharing unavailable');
  const file = new File(Paths.cache, `${name}.${format}`);
  if(format==='pdf') {
   const {printToFileAsync} = await import('expo-print');
   const generated = new File((await printToFileAsync({html:content,width:842,height:595})).uri);
   try {
    if(file.exists) file.delete();
    generated.move(file);
   } catch(error) {
    if(generated.exists) generated.delete();
    throw error;
   }
  } else {
   file.create({overwrite:true});
   file.write(content);
  }
  // A receiver can open the shared URI after the share sheet closes.
  await sharing.shareAsync(file.uri,{dialogTitle:name,mimeType:format==='pdf'?'application/pdf':'text/csv',UTI:format==='pdf'?'com.adobe.pdf':'public.comma-separated-values-text'});
 });
}
