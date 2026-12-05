import type { Language } from './messages';

/** Uppercases only the first letter ("dezembro de 2026" -> "Dezembro de 2026"); `textTransform: 'capitalize'` would also turn "de" into "De". */
export function capitalizeFirst(text: string, language: Language): string {
  return text ? text.charAt(0).toLocaleUpperCase(language) + text.slice(1) : text;
}
