/**
 * Selective download of a farm for field work without a connection (plan section 10, first delivery).
 *
 * Each dataset (dairy/beef animals and batches, stock items and alerts) is saved as ONE bundle written
 * only after it downloads completely: an interrupted update keeps the previous intact bundle. Offline,
 * list and detail reads are answered from the bundle with the same page size (20) as the server.
 * Bundles live in the session scope (user + organization), carry the farm in their key, expire with
 * the snapshot policy (72 h) and are cleared at sign-out with the rest of the scope.
 */
export const PAGE_SIZE = 20;
export const MAX_PAGES = 25;           // up to 500 rows per dataset
export const MAX_DETAILS = 60;         // detail records downloaded per dataset
export const MAX_BUNDLE_CHARS = 900_000; // below the 1 MB snapshot limit

export type Production = 'beef' | 'dairy';
export type DatasetId = `herd:${Production}:${'animals' | 'batches'}` | 'stock:items' | 'stock:alerts' | 'stock:summary';
export type Row = Record<string, unknown> & { id?: string };
export type Bundle = { dataset: DatasetId; farm: string; updatedAt: number; rows: Row[]; details: Record<string, unknown>; truncated: boolean; summary?: unknown };
export type DatasetState = { dataset: DatasetId; updatedAt: number | null; count: number; truncated: boolean; failed: boolean };
export type FarmManifest = { farm: string; farmName: string; startedAt: number; finishedAt: number | null; datasets: DatasetState[] };

export const bundleKey = (farm: string, dataset: DatasetId) => `farmBundle:${farm}:${dataset}`;
export const manifestKey = (farm: string) => `farmDownload:${farm}`;

/** JSON with sorted keys, so equivalent queries map to the same local copy whatever the field order. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Keeps detail records while the bundle stays under the size budget; reports truncation. */
export function buildBundle(dataset: DatasetId, farm: string, rows: Row[], details: Record<string, unknown>, truncated: boolean, now: number, summary?: unknown): Bundle {
  const kept: Record<string, unknown> = {};
  let size = JSON.stringify(rows).length + JSON.stringify(summary ?? null).length;
  let cut = truncated;
  for (const [id, detail] of Object.entries(details)) {
    const next = JSON.stringify(detail).length;
    if (size + next > MAX_BUNDLE_CHARS) { cut = true; break; }
    kept[id] = detail; size += next;
  }
  if (size > MAX_BUNDLE_CHARS) throw new Error('bundle too large');
  return { dataset, farm, updatedAt: now, rows, details: kept, truncated: cut, summary };
}

const matches = (row: Row, search: string) => !search || Object.values(row).some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

/** One page from a bundle, or null when the filters need the server (the screen then shows it is offline). */
export function pageFromBundle(bundle: Bundle, query: { page: number; search?: string }) {
  const rows = bundle.rows.filter(row => matches(row, query.search ?? ''));
  const from = (query.page - 1) * PAGE_SIZE;
  return { count: rows.length, next: from + PAGE_SIZE < rows.length ? `offline:${query.page + 1}` : null, previous: query.page > 1 ? `offline:${query.page - 1}` : null, results: rows.slice(from, from + PAGE_SIZE) };
}

/** Which bundle answers an offline read (only the default filters that the download covers). */
export function bundleFor(name: string, args: unknown[]): { farm: string; dataset: DatasetId; detail?: string } | null {
  const [first, second, third, fourth] = args as [Record<string, unknown> | string, unknown, unknown, unknown];
  if (name === 'cattleList' && first && typeof first === 'object') {
    const query = first as { production?: Production; kind?: 'animals' | 'batches'; farm?: string; status?: string; batch?: string };
    if (!query.farm || query.batch || (query.status ?? 'active') !== 'active' || !query.production || !query.kind) return null;
    return { farm: query.farm, dataset: `herd:${query.production}:${query.kind}` };
  }
  if (name === 'cattleDetail' && typeof first === 'string' && typeof second === 'string' && typeof fourth === 'string') {
    return { farm: fourth, dataset: `herd:${third as Production}:${first as 'animals' | 'batches'}`, detail: second };
  }
  return null;
}

/** Stock is per organization: its bundles use this key in place of a farm. */
export const STOCK_SCOPE = 'organization';

export function inventoryBundleFor(name: string, args: unknown[]): { dataset: DatasetId; detail?: string } | null {
  const [first, second] = args as [Record<string, unknown> | string, unknown];
  if (name === 'inventorySummary') return { dataset: 'stock:summary' };
  if (name === 'inventoryPage' && first && typeof first === 'object') {
    const query = first as { kind?: string; category?: string; status?: string };
    if ((query.category ?? '') !== '' || (query.status ?? 'all') !== 'all') return null;
    if (query.kind === 'items') return { dataset: 'stock:items' };
    if (query.kind === 'alerts') return { dataset: 'stock:alerts' };
    return null;
  }
  if (name === 'inventoryDetail' && first === 'items' && typeof second === 'string') return { dataset: 'stock:items', detail: second };
  return null;
}

/** Answer for an offline read from a bundle; null when the bundle does not cover it. */
export function answerFromBundle(bundle: Bundle, read: { detail?: string }, args: unknown[]) {
  if (bundle.dataset === 'stock:summary') return bundle.summary ?? null;
  if (read.detail) return bundle.details[read.detail] ?? null;
  const query = (args[0] ?? {}) as { page?: number; search?: string };
  return pageFromBundle(bundle, { page: query.page ?? 1, search: query.search });
}

export function datasetsFor(productions: Production[], stock: boolean): DatasetId[] {
  const herd = productions.flatMap(production => [`herd:${production}:animals`, `herd:${production}:batches`] as DatasetId[]);
  return [...herd, ...(stock ? (['stock:summary', 'stock:items', 'stock:alerts'] as DatasetId[]) : [])];
}
