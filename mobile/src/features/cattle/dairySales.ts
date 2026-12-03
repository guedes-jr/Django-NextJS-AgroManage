import {z} from 'zod';
import type {Language} from '../../i18n/messages';

/** Pecuária leiteira › Vendas de animais: same API and rules as the web (cattle/dairy-sales/). */
export const dairySaleReasons=['normal','cull','low_production','health','reproductive','surplus','age','other'] as const;
export type DairySaleReason=typeof dairySaleReasons[number];
const decimal=z.union([z.string(),z.number()]).transform(v=>String(v));
export const dairySaleSchema=z.object({id:z.uuid(),date:z.iso.date(),animal:z.uuid(),identifier:z.string(),name:z.string(),farm:z.uuid(),farm_name:z.string(),
 lot:z.string(),category:z.string(),reason:z.string(),buyer:z.string(),weight_kg:decimal.nullable(),amount:decimal,notes:z.string()});
export type DairySale=z.infer<typeof dairySaleSchema>;
export const dairySalesPageSchema=z.object({count:z.number(),next:z.string().nullable(),previous:z.string().nullable(),results:z.array(dairySaleSchema),
 totals:z.object({animals:z.number(),value:decimal,average:decimal.nullable(),month:decimal,filtered_value:decimal})});
export type DairySalesPage=z.infer<typeof dairySalesPageSchema>;
/** "3.500,00", "3500,5" or "3500.50" → "3500.50"; empty when not a positive amount. */
export function parseSaleAmount(text:string){
 const clean=text.replace(/[^\d.,]/g,'');
 if(!clean)return '';
 const normalized=clean.includes(',')?clean.replace(/\./g,'').replace(',','.'):clean.split('.').length>2?clean.replace(/\./g,''):clean;
 const value=Number(normalized);
 return Number.isFinite(value)&&value>0?value.toFixed(2):'';
}
export const dairySaleCommandSchema=z.object({animals:z.array(z.uuid()).min(1).max(50),date:z.iso.date(),buyer:z.string().trim().max(200),reason:z.enum(dairySaleReasons),
 reason_other:z.string().trim().max(200),amount:z.string().regex(/^\d+\.\d{2}$/),notes:z.string().trim().max(1500),request_key:z.uuid()})
 .refine(v=>v.reason!=='other'||!!v.reason_other,{path:['reason_other']});
export type DairySaleCommand=z.infer<typeof dairySaleCommandSchema>;
export const dairySaleResultSchema=z.object({animals:z.number(),amount:decimal,replayed:z.boolean()});

const pt={title:'Vendas de animais',subtitle:'Bezerros, novilhas e vacas vendidos, com valor e média.',animals:'Animais vendidos',total:'Valor total',average:'Média por animal',month:'Vendido no mês',
 newSale:'Nova venda',newTitle:'Nova venda de animais',newHint:'Vacas, novilhas ou bezerros',chooseAnimals:'Escolher animais',choose:'Animais *',animalsSearch:'Brinco ou nome',noAnimals:'Nenhum animal ativo encontrado.',
 selected:'{count} selecionado(s)',done:'Concluir',date:'Data',buyer:'Comprador (opcional)',reason:'Motivo da venda',reasonOther:'Qual o motivo?',amount:'Valor vendido (R$) *',amountTotal:'Total {total}',
 amountAverage:'Total {total} · média {average} por animal',notes:'Observação (opcional)',review:'Revisar venda',edit:'Corrigir',submit:'Registrar venda',needAnimals:'Escolha ao menos um animal.',
 needAmount:'Informe o valor vendido.',needReason:'Informe o motivo da venda.',saved:'Venda registrada. Entra no Dashboard e nos Relatórios.',uncertain:'Não foi possível confirmar o envio. Toque em Registrar venda de novo: a mesma venda não é lançada duas vezes.',
 history:'Vendas',historyHint:'Venda de animais e receitas no financeiro',search:'Buscar registros',empty:'Nenhuma venda lançada ainda.',emptySearch:'Nenhum registro para a busca.',reasonLabel:'Motivo',
 delete:'Excluir venda',deleteTitle:'Excluir esta venda?',deleteBody:'A venda sai do histórico, do Dashboard e dos Relatórios, a receita é cancelada no Financeiro e o animal volta para o rebanho.',cancel:'Cancelar',
 deleted:'Venda excluída.',heads:'1 cabeça',offline:'Conecte-se para registrar ou excluir vendas.',back:'Voltar',
 reasons:{normal:'Venda normal',cull:'Descarte',low_production:'Baixa produção',health:'Problema de saúde',reproductive:'Problema reprodutivo (vaca vazia)',surplus:'Excesso de animais',age:'Idade avançada',other:'Outro'}};
type Copy=typeof pt;
const en:Copy={title:'Animal sales',subtitle:'Calves, heifers and cows sold, with value and average.',animals:'Animals sold',total:'Total value',average:'Average per animal',month:'Sold this month',
 newSale:'New sale',newTitle:'New animal sale',newHint:'Cows, heifers or calves',chooseAnimals:'Choose animals',choose:'Animals *',animalsSearch:'Tag or name',noAnimals:'No active animal found.',
 selected:'{count} selected',done:'Done',date:'Date',buyer:'Buyer (optional)',reason:'Reason for sale',reasonOther:'What is the reason?',amount:'Sale value (R$) *',amountTotal:'Total {total}',
 amountAverage:'Total {total} · average {average} per animal',notes:'Note (optional)',review:'Review sale',edit:'Edit',submit:'Record sale',needAnimals:'Choose at least one animal.',
 needAmount:'Enter the sale value.',needReason:'Enter the reason for the sale.',saved:'Sale recorded. Included in the Dashboard and Reports.',uncertain:'The submission could not be confirmed. Tap Record sale again: the same sale is never recorded twice.',
 history:'Sales',historyHint:'Animal sales and income in finance',search:'Search records',empty:'No sale recorded yet.',emptySearch:'No records match the search.',reasonLabel:'Reason',
 delete:'Delete sale',deleteTitle:'Delete this sale?',deleteBody:'The sale leaves the history, the Dashboard and the Reports, the income is cancelled in Finance and the animal returns to the herd.',cancel:'Cancel',
 deleted:'Sale deleted.',heads:'1 head',offline:'Connect to record or delete sales.',back:'Back',
 reasons:{normal:'Regular sale',cull:'Cull',low_production:'Low production',health:'Health problem',reproductive:'Reproductive problem (open cow)',surplus:'Too many animals',age:'Advanced age',other:'Other'}};
const es:Copy={title:'Ventas de animales',subtitle:'Terneros, novillas y vacas vendidos, con valor y promedio.',animals:'Animales vendidos',total:'Valor total',average:'Promedio por animal',month:'Vendido en el mes',
 newSale:'Nueva venta',newTitle:'Nueva venta de animales',newHint:'Vacas, novillas o terneros',chooseAnimals:'Elegir animales',choose:'Animales *',animalsSearch:'Arete o nombre',noAnimals:'No se encontró ningún animal activo.',
 selected:'{count} seleccionado(s)',done:'Listo',date:'Fecha',buyer:'Comprador (opcional)',reason:'Motivo de la venta',reasonOther:'¿Cuál es el motivo?',amount:'Valor vendido (R$) *',amountTotal:'Total {total}',
 amountAverage:'Total {total} · promedio {average} por animal',notes:'Observación (opcional)',review:'Revisar venta',edit:'Corregir',submit:'Registrar venta',needAnimals:'Elija al menos un animal.',
 needAmount:'Informe el valor vendido.',needReason:'Informe el motivo de la venta.',saved:'Venta registrada. Entra en el Panel y en los Informes.',uncertain:'No se pudo confirmar el envío. Toque Registrar venta de nuevo: la misma venta nunca se registra dos veces.',
 history:'Ventas',historyHint:'Venta de animales e ingresos en finanzas',search:'Buscar registros',empty:'Aún no hay ventas.',emptySearch:'Ningún registro para la búsqueda.',reasonLabel:'Motivo',
 delete:'Eliminar venta',deleteTitle:'¿Eliminar esta venta?',deleteBody:'La venta sale del historial, del Panel y de los Informes, el ingreso se cancela en Finanzas y el animal vuelve al rebaño.',cancel:'Cancelar',
 deleted:'Venta eliminada.',heads:'1 cabeza',offline:'Conéctese para registrar o eliminar ventas.',back:'Volver',
 reasons:{normal:'Venta normal',cull:'Descarte',low_production:'Baja producción',health:'Problema de salud',reproductive:'Problema reproductivo (vaca vacía)',surplus:'Exceso de animales',age:'Edad avanzada',other:'Otro'}};
const ptPT:Copy={...pt,subtitle:'Vitelos, novilhas e vacas vendidos, com valor e média.',newHint:'Vacas, novilhas ou vitelos',submit:'Registar venda',saved:'Venda registada. Entra no Painel e nos Relatórios.',
 uncertain:'Não foi possível confirmar o envio. Toque em Registar venda de novo: a mesma venda não é lançada duas vezes.',search:'Pesquisar registos',empty:'Ainda não há vendas registadas.',emptySearch:'Nenhum registo para a pesquisa.',
 deleteBody:'A venda sai do histórico, do Painel e dos Relatórios, a receita é cancelada nas Finanças e o animal volta ao efetivo.',offline:'Ligue-se à rede para registar ou eliminar vendas.'};
export const dairySalesMessages:Record<Language,Copy>={'pt-BR':pt,'pt-PT':ptPT,en,es};
export const fill=(text:string,values:Record<string,string|number>)=>text.replace(/\{(\w+)\}/g,(_,key:string)=>String(values[key]??''));
