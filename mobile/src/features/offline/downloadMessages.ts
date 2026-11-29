import type { Language } from '../../i18n/messages';

const pt = {
  open: 'Baixar para usar sem rede', title: 'Uso sem rede', noFarm: 'Escolha uma fazenda no menu para baixar seus dados.',
  intro: 'Baixe rebanho e estoque da fazenda escolhida para consultar em campo sem conexão. As cópias valem por 72 horas e são apagadas ao sair da conta.',
  download: 'Baixar agora', update: 'Atualizar download', remove: 'Remover download', downloading: 'Baixando {done} de {total}…',
  never: 'Ainda não baixado', updated: 'Atualizado em {date}', records: '{count} registros', truncated: 'Parte do conteúdo não coube no aparelho; consulte o restante com conexão.',
  failed: 'Falhou nesta atualização; a cópia anterior foi mantida.', expired: 'Cópia vencida: atualize com conexão.', offline: 'Sem conexão: conecte-se para baixar ou atualizar.',
  removed: 'Download removido.', done: 'Download concluído.', error: 'Não foi possível baixar agora. A cópia anterior foi mantida.',
  datasets: { 'herd:dairy:animals': 'Leite · animais', 'herd:dairy:batches': 'Leite · lotes', 'herd:beef:animals': 'Corte · animais', 'herd:beef:batches': 'Corte · lotes', 'stock:summary': 'Estoque · resumo', 'stock:items': 'Estoque · produtos', 'stock:alerts': 'Estoque · alertas' },
};
type Copy = typeof pt;
export const downloadMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, noFarm: 'Escolha uma exploração no menu para descarregar os dados.', intro: 'Descarregue efetivo e existências da exploração escolhida para consultar no campo sem ligação. As cópias valem 72 horas e são apagadas ao terminar sessão.', open: 'Descarregar para usar sem rede', download: 'Descarregar agora', update: 'Atualizar transferência', remove: 'Remover transferência', downloading: 'A descarregar {done} de {total}…', never: 'Ainda não descarregado', offline: 'Sem ligação: ligue-se para descarregar ou atualizar.', removed: 'Transferência removida.', done: 'Transferência concluída.', error: 'Não foi possível descarregar agora. A cópia anterior foi mantida.', datasets: { ...pt.datasets, 'stock:summary': 'Existências · resumo', 'stock:items': 'Existências · produtos', 'stock:alerts': 'Existências · alertas' } },
  en: {
    open: 'Download for offline use', title: 'Offline use', noFarm: 'Choose a farm in the menu to download its data.',
    intro: 'Download herd and stock of the chosen farm to check them in the field without a connection. Copies last 72 hours and are erased when you sign out.',
    download: 'Download now', update: 'Update download', remove: 'Remove download', downloading: 'Downloading {done} of {total}…',
    never: 'Not downloaded yet', updated: 'Updated on {date}', records: '{count} records', truncated: 'Part of the content did not fit on the device; check the rest online.',
    failed: 'Failed in this update; the previous copy was kept.', expired: 'Copy expired: update it online.', offline: 'Offline: connect to download or update.',
    removed: 'Download removed.', done: 'Download finished.', error: 'Could not download now. The previous copy was kept.',
    datasets: { 'herd:dairy:animals': 'Dairy · animals', 'herd:dairy:batches': 'Dairy · batches', 'herd:beef:animals': 'Beef · animals', 'herd:beef:batches': 'Beef · batches', 'stock:summary': 'Stock · summary', 'stock:items': 'Stock · products', 'stock:alerts': 'Stock · alerts' },
  },
  es: {
    open: 'Descargar para usar sin red', title: 'Uso sin red', noFarm: 'Elija una finca en el menú para descargar sus datos.',
    intro: 'Descargue rebaño e inventario de la finca elegida para consultarlos en el campo sin conexión. Las copias valen 72 horas y se borran al cerrar sesión.',
    download: 'Descargar ahora', update: 'Actualizar descarga', remove: 'Quitar descarga', downloading: 'Descargando {done} de {total}…',
    never: 'Aún no descargado', updated: 'Actualizado el {date}', records: '{count} registros', truncated: 'Parte del contenido no cupo en el dispositivo; consulte el resto con conexión.',
    failed: 'Falló en esta actualización; se mantuvo la copia anterior.', expired: 'Copia vencida: actualícela con conexión.', offline: 'Sin conexión: conéctese para descargar o actualizar.',
    removed: 'Descarga quitada.', done: 'Descarga terminada.', error: 'No fue posible descargar ahora. Se mantuvo la copia anterior.',
    datasets: { 'herd:dairy:animals': 'Leche · animales', 'herd:dairy:batches': 'Leche · lotes', 'herd:beef:animals': 'Carne · animales', 'herd:beef:batches': 'Carne · lotes', 'stock:summary': 'Inventario · resumen', 'stock:items': 'Inventario · productos', 'stock:alerts': 'Inventario · alertas' },
  },
};
export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
