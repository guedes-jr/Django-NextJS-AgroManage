import type {Language} from '../../i18n/messages';

type Copy={
 askTitle:string;askBody:(segment:string,limit:number,metric:string,tier:string,used:number)=>string;askUpgrade:(tier:string)=>string;
 askMember:(tier:string)=>string;askQuote:string;later:string;seeValues:string;valuesTitle:string;newTier:string;thisMonth:string;
 thisMonthDetail:(days:number,total:number)=>string;thisMonthTotal:(total:string)=>string;thisYearTotal:(total:string)=>string;
 trialNow:string;noPeriod:string;nextMonths:string;nextYears:string;perMonth:(value:string)=>string;perYear:(value:string)=>string;
 nextFrom:(date:string)=>string;today:(value:string)=>string;back:string;confirm:string;stale:string;error:string;
 done:(tier:string)=>string;doneInvoice:(number:string,value:string)=>string;doneNoInvoice:string;
};
const pt:Copy={
 askTitle:'Quantidade acima do plano',
 askBody:(segment,limit,metric,tier,used)=>`O plano de ${segment} cobre até ${limit} ${metric} (faixa “${tier}”), e hoje a fazenda tem ${used}.`,
 askUpgrade:tier=>`Para continuar dentro do plano, a assinatura passa para a faixa “${tier}”. Deseja aumentar o plano? Na próxima janela você vê os valores antes de confirmar.`,
 askMember:tier=>`Para continuar dentro do plano, a assinatura precisa passar para a faixa “${tier}”. Peça ao administrador da organização para aumentar o plano.`,
 askQuote:'A próxima faixa é sob consulta. Fale com nossa equipe para ajustar o plano.',
 later:'Agora não',seeValues:'Sim, ver valores',valuesTitle:'Confirme o novo valor',newTier:'Nova faixa',thisMonth:'Neste mês',
 thisMonthDetail:(days,total)=>`Diferença proporcional aos ${days} dias que faltam de ${total}, cobrada hoje em uma fatura à parte.`,
 thisMonthTotal:total=>`Total deste mês com o ajuste: ${total}`,thisYearTotal:total=>`Total do ano atual com o ajuste: ${total}`,
 trialNow:'sem cobrança agora: a assinatura está no período de teste.',noPeriod:'sem cobrança proporcional: o período de cobrança ainda não começou.',
 nextMonths:'Próximos meses',nextYears:'Próximas renovações',perMonth:value=>`${value} por mês`,perYear:value=>`${value} por ano`,
 nextFrom:date=>`A partir de ${date}.`,today:value=>`Hoje: ${value} por mês.`,back:'Voltar',confirm:'Confirmar aumento',
 stale:'Os valores mudaram desde a simulação. Confira os novos valores antes de confirmar.',error:'Não foi possível concluir agora. Tente de novo em instantes.',
 done:tier=>`Plano atualizado para a faixa “${tier}”.`,doneInvoice:(number,value)=>`A fatura ${number}, de ${value}, foi gerada com a diferença deste mês.`,
 doneNoInvoice:'Nada a pagar agora: o novo valor vale a partir da próxima cobrança.',
};
export const planLimitMessages:Record<Language,Copy>={
 'pt-BR':pt,
 'pt-PT':{...pt,
  askUpgrade:tier=>`Para continuar dentro do plano, a assinatura passa para a faixa “${tier}”. Pretende aumentar o plano? Na janela seguinte vê os valores antes de confirmar.`,
  askMember:tier=>`Para continuar dentro do plano, a assinatura tem de passar para a faixa “${tier}”. Peça ao administrador da organização para aumentar o plano.`,
  askQuote:'A faixa seguinte é sob consulta. Fale com a nossa equipa para ajustar o plano.',
  thisMonthDetail:(days,total)=>`Diferença proporcional aos ${days} dias que faltam de ${total}, cobrada hoje numa fatura à parte.`,
  trialNow:'sem cobrança agora: a assinatura está no período experimental.',error:'Não foi possível concluir agora. Tente novamente dentro de instantes.'},
 en:{
  askTitle:'Quantity above the plan',
  askBody:(segment,limit,metric,tier,used)=>`The ${segment} plan covers up to ${limit} ${metric} (tier “${tier}”), and the farm has ${used} today.`,
  askUpgrade:tier=>`To stay within the plan, the subscription moves to the “${tier}” tier. Do you want to upgrade the plan? The next window shows the amounts before you confirm.`,
  askMember:tier=>`To stay within the plan, the subscription needs to move to the “${tier}” tier. Ask the organization administrator to upgrade the plan.`,
  askQuote:'The next tier is priced on request. Contact our team to adjust the plan.',
  later:'Not now',seeValues:'Yes, see amounts',valuesTitle:'Confirm the new amount',newTier:'New tier',thisMonth:'This month',
  thisMonthDetail:(days,total)=>`Prorated difference for the ${days} days left out of ${total}, charged today on a separate invoice.`,
  thisMonthTotal:total=>`This month’s total with the adjustment: ${total}`,thisYearTotal:total=>`This year’s total with the adjustment: ${total}`,
  trialNow:'no charge now: the subscription is in its trial period.',noPeriod:'no prorated charge: the billing period has not started yet.',
  nextMonths:'Next months',nextYears:'Next renewals',perMonth:value=>`${value} per month`,perYear:value=>`${value} per year`,
  nextFrom:date=>`From ${date}.`,today:value=>`Today: ${value} per month.`,back:'Back',confirm:'Confirm upgrade',
  stale:'The amounts changed since the simulation. Check the new amounts before confirming.',error:'It was not possible to finish now. Try again in a moment.',
  done:tier=>`Plan updated to the “${tier}” tier.`,doneInvoice:(number,value)=>`Invoice ${number}, for ${value}, was created with this month’s difference.`,
  doneNoInvoice:'Nothing to pay now: the new amount applies from the next charge.',
 },
 es:{
  askTitle:'Cantidad por encima del plan',
  askBody:(segment,limit,metric,tier,used)=>`El plan de ${segment} cubre hasta ${limit} ${metric} (rango “${tier}”), y hoy la finca tiene ${used}.`,
  askUpgrade:tier=>`Para seguir dentro del plan, la suscripción pasa al rango “${tier}”. ¿Desea ampliar el plan? En la siguiente ventana verá los valores antes de confirmar.`,
  askMember:tier=>`Para seguir dentro del plan, la suscripción necesita pasar al rango “${tier}”. Pida al administrador de la organización que amplíe el plan.`,
  askQuote:'El siguiente rango es bajo consulta. Hable con nuestro equipo para ajustar el plan.',
  later:'Ahora no',seeValues:'Sí, ver valores',valuesTitle:'Confirme el nuevo valor',newTier:'Nuevo rango',thisMonth:'Este mes',
  thisMonthDetail:(days,total)=>`Diferencia proporcional a los ${days} días que faltan de ${total}, cobrada hoy en una factura aparte.`,
  thisMonthTotal:total=>`Total de este mes con el ajuste: ${total}`,thisYearTotal:total=>`Total del año actual con el ajuste: ${total}`,
  trialNow:'sin cobro ahora: la suscripción está en período de prueba.',noPeriod:'sin cobro proporcional: el período de facturación aún no comenzó.',
  nextMonths:'Próximos meses',nextYears:'Próximas renovaciones',perMonth:value=>`${value} por mes`,perYear:value=>`${value} por año`,
  nextFrom:date=>`A partir del ${date}.`,today:value=>`Hoy: ${value} por mes.`,back:'Volver',confirm:'Confirmar ampliación',
  stale:'Los valores cambiaron desde la simulación. Revise los nuevos valores antes de confirmar.',error:'No fue posible terminar ahora. Inténtelo de nuevo en unos instantes.',
  done:tier=>`Plan actualizado al rango “${tier}”.`,doneInvoice:(number,value)=>`Se generó la factura ${number}, de ${value}, con la diferencia de este mes.`,
  doneNoInvoice:'Nada que pagar ahora: el nuevo valor rige desde el próximo cobro.',
 },
};
