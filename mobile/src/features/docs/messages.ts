import type { Language } from '../../i18n/messages';

const pt = { favorites: 'Documentação favorita', noFavorites: 'Nenhum artigo favoritado.', requests: 'Minhas sugestões de melhoria', noRequests: 'Nenhuma sugestão enviada.',
  newRequest: 'Sugerir melhoria', openDocs: 'Abrir a documentação', failed: 'Não foi possível carregar.', status: { analysis: 'Em análise', development: 'Em desenvolvimento', done: 'Feito', declined: 'Não aprovado' } };
type Copy = typeof pt;
export const docsMessages: Record<Language, Copy> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, requests: 'As minhas sugestões de melhoria', noFavorites: 'Nenhum artigo favorito.' },
  en: { favorites: 'Favorite documentation', noFavorites: 'No favorite articles.', requests: 'My improvement suggestions', noRequests: 'No suggestions sent.', newRequest: 'Suggest an improvement',
    openDocs: 'Open the documentation', failed: 'Could not load.', status: { analysis: 'Under review', development: 'In development', done: 'Done', declined: 'Not approved' } },
  es: { favorites: 'Documentación favorita', noFavorites: 'Ningún artículo favorito.', requests: 'Mis sugerencias de mejora', noRequests: 'Ninguna sugerencia enviada.', newRequest: 'Sugerir una mejora',
    openDocs: 'Abrir la documentación', failed: 'No fue posible cargar.', status: { analysis: 'En análisis', development: 'En desarrollo', done: 'Hecho', declined: 'No aprobado' } },
};
